package custody

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
	"tracparc/server/internal/loyalty"
)

// Event is one submitted custody event. EventUUID is client-generated and is the
// idempotency key: retries can never duplicate. CapturedAt is device time; the
// server records received_at separately and never conflates the two.
type Event struct {
	EventUUID  string `json:"event_uuid"`
	ParcelID   int64  `json:"parcel_id"`
	EventType  string `json:"event_type"`
	CapturedAt string `json:"captured_at"`
	Payload    string `json:"payload"`
}

// Result is the per-event outcome; Duplicate is success, not failure.
type Result struct {
	EventUUID   string `json:"event_uuid"`
	Accepted    bool   `json:"accepted"`
	Duplicate   bool   `json:"duplicate"`
	Status      string `json:"status,omitempty"`
	ReleaseCode string `json:"release_code,omitempty"` // set only for id_issued
	Error       string `json:"error,omitempty"`
}

// eventRoles is the authority matrix; the rule lives HERE, in the ingestion
// pipeline, not the HTTP handler — a rule in a handler is not enforced.
var eventRoles = map[string][]string{
	Registered:       {"customer", "depot_handler", "parcel_ops_manager"},
	PriceConfirmed:   {"depot_handler", "parcel_ops_manager"},
	PaymentConfirmed: {"depot_handler", "parcel_ops_manager"},
	IDIssued:         {"depot_handler", "parcel_ops_manager"},
	// Dispatch is the depot counter's hand-over; a crew member never originates it.
	Dispatched: {"depot_handler"},
	InTransit:  {"vehicle_crew"},
	Arrived:    {"depot_handler", "vehicle_crew"},
	// parcel_ops_manager is admitted only for the §6.12 lost-code override,
	// which is evidence appended to the log, not an exception to it.
	Released: {"depot_handler", "parcel_ops_manager"},
}

func roleMay(role, eventType string) bool {
	return slices.Contains(eventRoles[eventType], role)
}

// releaseAlphabet survives being read aloud over a phone: no 0/O/1/I.
const releaseAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

// NewReleaseCode mints the single-use proof-of-entitlement code; only its hash is stored.
func NewReleaseCode() (plain, hash string) {
	var b [8]byte
	_, _ = rand.Read(b[:])
	out := make([]byte, 8)
	for i, v := range b {
		out[i] = releaseAlphabet[int(v)%len(releaseAlphabet)]
	}
	plain = string(out)
	return plain, auth.Hash(plain)
}

// Ingest records one custody event in one tenant-scoped transaction: the event,
// its side effects and its notification land together or not at all. Domain
// rejections come back in Result, not as errors, so the client can tell them
// apart from a failed transaction when deciding whether to retry its queue.
func Ingest(ctx context.Context, p *db.Pool, saccoID, actorID int64, actorRole string, ev Event) (Result, error) {
	var res Result
	err := db.WithTx(ctx, p, saccoID, func(tx db.Tx) error {
		var err error
		res, err = IngestTx(ctx, tx, saccoID, actorID, actorRole, ev)
		return err
	})
	return res, err
}

// IngestTx appends one event inside an existing tenant-scoped transaction, so
// parcel registration can write the chain's first event in the same tx. A
// rejected event is not written at all: a refused handover leaves no trace.
func IngestTx(ctx context.Context, tx db.Tx, saccoID, actorID int64, actorRole string, ev Event) (Result, error) {
	res := Result{EventUUID: ev.EventUUID}

	if !Known(ev.EventType) {
		res.Error = fmt.Sprintf("unknown event type %q", ev.EventType)
		return res, nil
	}
	// step 0.5 — the authority matrix, before anything else is even read.
	if !roleMay(actorRole, ev.EventType) {
		res.Error = fmt.Sprintf("role %s may not record %s", actorRole, ev.EventType)
		return res, nil
	}

	// 1. Replay check: a duplicate is SUCCESS, checked before the transition
	//    so a replayed 'arrived' is not wrongly called illegal.
	var exists bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM custody_events WHERE event_uuid = $1)`,
		ev.EventUUID).Scan(&exists); err != nil {
		return res, err
	}
	if exists {
		res.Accepted, res.Duplicate = true, true
		return res, nil
	}

	// 2. RLS makes another SACCO's parcel invisible, so "not found" is also
	//    the answer to a cross-tenant probe.
	var code, from string
	err := tx.QueryRow(ctx, `
                        SELECT p.code,
                               COALESCE((SELECT ce.event_type
                                         FROM custody_events ce
                                         WHERE ce.parcel_id = p.id
                                         ORDER BY ce.received_at DESC, ce.id DESC
                                         LIMIT 1), '')
                        FROM parcels p
                        WHERE p.id = $1`, ev.ParcelID).Scan(&code, &from)
	if errors.Is(err, pgx.ErrNoRows) {
		res.Error = "parcel not found"
		return res, nil
	}
	if err != nil {
		return res, err
	}

	// 2.5 — vehicle scope: the matrix says a crew may record this event type,
	// scope says only for parcels on their own truck.
	if actorRole == "vehicle_crew" {
		ownVehicle, err := CrewVehicle(ctx, tx, actorID)
		if err != nil {
			return res, err
		}
		if ownVehicle == nil {
			res.Error = "this crew member has no vehicle assigned — ask the depot to assign one"
			return res, nil
		}
		allowed, err := MayCrewTouch(ctx, tx, actorID, ev.ParcelID)
		if err != nil {
			return res, err
		}
		if !allowed {
			res.Error = "vehicle_crew may only record custody events for parcels in their vehicle"
			return res, nil
		}
	}

	if !Allowed(from, ev.EventType) {
		res.Error = (&IllegalTransition{ParcelCode: code, From: from, To: ev.EventType}).Error()
		return res, nil
	}

	// 3.5 — payload and release-code checks MUST gate the append: a rejection
	// has to leave the log unchanged (they once ran after the insert).
	switch ev.EventType {
	case PriceConfirmed:
		var q struct {
			SizeClass string  `json:"size_class"`
			Charge    float64 `json:"charge"`
		}
		if err := json.Unmarshal([]byte(ev.Payload), &q); err != nil ||
			(q.SizeClass != "small" && q.SizeClass != "medium" && q.SizeClass != "large") ||
			q.Charge < 0 {
			res.Error = `price_confirmed needs payload {"size_class","charge"}`
			return res, nil
		}
	case Dispatched:
		// A dispatch must name a real vehicle: a ghost vehicle would put the
		// parcel on a truck nobody drives — stuck in "with_vehicle".
		var q struct {
			VehicleID *int64 `json:"vehicle_id"`
			Depot     string `json:"depot"`
		}
		if err := json.Unmarshal([]byte(ev.Payload), &q); err != nil {
			res.Error = `dispatched needs payload {"vehicle_id","depot"}`
			return res, nil
		}
		if q.VehicleID == nil || *q.VehicleID <= 0 {
			res.Error = "dispatched needs a vehicle_id"
			return res, nil
		}
		knownVehicle, err := vehicleExists(ctx, tx, saccoID, *q.VehicleID)
		if err != nil {
			return res, err
		}
		if !knownVehicle {
			res.Error = fmt.Sprintf("dispatched needs an active vehicle of this SACCO (vehicle_id %d is not one)", *q.VehicleID)
			return res, nil
		}
		depot := strings.TrimSpace(q.Depot)
		if depot == "" {
			res.Error = "dispatched needs an origin depot"
			return res, nil
		}
		knownDepot, err := depotExists(ctx, tx, saccoID, depot)
		if err != nil {
			return res, err
		}
		if !knownDepot {
			res.Error = fmt.Sprintf("dispatched needs a known origin depot (%q is not in the depot registry)", depot)
			return res, nil
		}
	case Arrived:
		var q struct {
			Depot string `json:"depot"`
		}
		if err := json.Unmarshal([]byte(ev.Payload), &q); err != nil {
			res.Error = `arrived needs payload {"depot"}`
			return res, nil
		}
		depot := strings.TrimSpace(q.Depot)
		if depot == "" {
			res.Error = "arrived needs a destination depot"
			return res, nil
		}
		knownDepot, err := depotExists(ctx, tx, saccoID, depot)
		if err != nil {
			return res, err
		}
		if !knownDepot {
			res.Error = fmt.Sprintf("arrived needs a known destination depot (%q is not in the depot registry)", depot)
			return res, nil
		}
	case Released:
		// The surrender: the code is consumed in the same transaction that appends.
		var q struct {
			ReleaseCode    string `json:"release_code"`
			OverrideReason string `json:"override_reason"`
		}
		if err := json.Unmarshal([]byte(ev.Payload), &q); err != nil {
			res.Error = `released needs payload {"release_code"}`
			return res, nil
		}
		switch {
		case q.ReleaseCode != "":
			tag, err := tx.Exec(ctx, `
                                UPDATE release_codes
                                SET consumed_at = now(), consumed_by = $3
                                WHERE parcel_id = $1 AND sacco_id = $2
                                  AND consumed_at IS NULL
                                  AND code_hash = $4`,
				saccoID, ev.ParcelID, actorID, auth.Hash(q.ReleaseCode))
			if err != nil {
				return res, err
			}
			if tag.RowsAffected() == 0 {
				res.Error = "invalid or already-used release code"
				return res, nil
			}
		case actorRole == "parcel_ops_manager" && q.OverrideReason != "":
			// Manager override: the reason sits in the append-only payload.
		default:
			res.Error = "released requires a release code (or a manager override_reason)"
			return res, nil
		}
	}

	// 4. Append. ON CONFLICT closes the race between the replay check and here.
	payload := ev.Payload
	if payload == "" {
		payload = "{}"
	}
	tag, err := tx.Exec(ctx, `
                        INSERT INTO custody_events
                          (event_uuid, sacco_id, parcel_id, event_type,
                           actor_id, captured_at, received_at, payload)
                        VALUES ($1, $2, $3, $4, $5, $6::timestamptz, now(), $7::jsonb)
                        ON CONFLICT (event_uuid) DO NOTHING`,
		ev.EventUUID, saccoID, ev.ParcelID, ev.EventType,
		actorID, ev.CapturedAt, payload)
	if err != nil {
		return res, err
	}
	if tag.RowsAffected() == 0 {
		res.Accepted, res.Duplicate = true, true
		return res, nil
	}
	res.Accepted = true

	// 4b — side effects follow the event, in the log's own transaction, so a
	// booking can never disagree with the event that confirmed it.
	switch ev.EventType {
	case PriceConfirmed:
		var q struct {
			SizeClass string  `json:"size_class"`
			Charge    float64 `json:"charge"`
		}
		// Payload already validated at step 3.5; this cannot fail.
		_ = json.Unmarshal([]byte(ev.Payload), &q)
		// BK-<parcel id> makes the code deterministic, so a re-quote updates
		// the one booking; it must be its own parameter — reusing $2 as both
		// bigint and text is PostgreSQL error 42P08.
		if _, err := tx.Exec(ctx, `
                INSERT INTO bookings (sacco_id, parcel_id, code, size_class, charge)
                VALUES ($1, $2, $3, $4, $5)
                ON CONFLICT (code) DO UPDATE
                  SET size_class = EXCLUDED.size_class,
                      charge = EXCLUDED.charge`,
			saccoID, ev.ParcelID, fmt.Sprintf("BK-%d", ev.ParcelID),
			q.SizeClass, q.Charge); err != nil {
			return res, err
		}
	case PaymentConfirmed:
		if _, err := tx.Exec(ctx, `
                UPDATE bookings SET payment_confirmed_at = now()
                WHERE parcel_id = $1 AND sacco_id = $2`,
			ev.ParcelID, saccoID); err != nil {
			return res, err
		}
	case IDIssued:
		// The recipient's single-use code; only the hash is stored.
		plain, hash := NewReleaseCode()
		if _, err := tx.Exec(ctx, `
                INSERT INTO release_codes (sacco_id, parcel_id, code_hash)
                VALUES ($1, $2, $3)`, saccoID, ev.ParcelID, hash); err != nil {
			return res, err
		}
		res.ReleaseCode = plain
	case Released:
		// Loyalty accrues in this transaction, so a reward can never disagree
		// with the delivery that earned it.
		if err := loyalty.Accrue(ctx, tx, saccoID, ev.ParcelID); err != nil {
			return res, err
		}
	}

	// 5. Notification lands with the event or not at all; SENDING is the
	//    dispatcher's job, so a gateway failure never touches the record.
	if _, err := tx.Exec(ctx, `
                        INSERT INTO notifications (sacco_id, parcel_id, channel, recipient)
                        SELECT $1, p.id, 'sms', p.sender_phone
                        FROM parcels p WHERE p.id = $2`, saccoID, ev.ParcelID); err != nil {
		return res, err
	}

	// 6. Status is derived, never read back from a stored field.
	err = tx.QueryRow(ctx,
		`SELECT status FROM parcel_status WHERE parcel_id = $1`,
		ev.ParcelID).Scan(&res.Status)
	return res, err
}
