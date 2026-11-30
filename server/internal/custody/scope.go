package custody

// Vehicle scope for crews.
//
// ANCHOR §8: a vehicle crew drives the route; depot staff hand the parcels
// over. The registry used to carry no crew→vehicle link at all, so the
// authority of a crew member was inferred from the custody log — whoever
// last dispatched a parcel owned that truck. That inference is too weak to
// be an authority: it made "which truck is this person driving" a side
// effect of the day's work, and it let a crew member with no truck touch
// every dispatched parcel until the first one narrowed it down.
//
// The roster (crew_assignments, migration 000011) states it instead: depot
// staff assign a crew member to a vehicle, and that assignment scopes what
// the crew member may touch. The rules:
//
//   - a crew member with no vehicle has no parcels: there is nothing on a
//     truck they do not drive;
//   - any crew event requires the parcel to have been dispatched, and to be
//     on the SAME vehicle the crew member drives — a crew member may not
//     touch another truck's load.
//
// The roster is the ONLY source of that authority. Deriving the truck from
// the custody log instead would make a crew member's reach depend on what
// they happened to touch first, which is not an authority at all.
//
// Without this, the role matrix alone would let any crew member record
// custody on any parcel in the SACCO. The matrix answers "may this ROLE
// record this EVENT"; the scope answers "may this CREW MEMBER record it on
// THIS PARCEL".

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/db"
)

// vehicleOf returns the vehicle recorded by the most recent dispatch on the
// given parcel. nil means the parcel was never dispatched, or the dispatch
// carried no vehicle id — in both cases there is no vehicle to be on.
func vehicleOf(ctx context.Context, tx db.Tx, parcelID int64) (*int64, error) {
	var vehicleID *int64
	err := tx.QueryRow(ctx, `
                SELECT CASE WHEN d.payload->>'vehicle_id' ~ '^[0-9]+$'
                            THEN (d.payload->>'vehicle_id')::bigint END
                  FROM custody_events d
                 WHERE d.parcel_id = $1 AND d.event_type = 'dispatched'
                 ORDER BY d.received_at DESC, d.id DESC
                 LIMIT 1`, parcelID).Scan(&vehicleID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return vehicleID, nil
}

// CrewVehicle returns the vehicle a crew member is driving.
//
// The roster answers it, and only the roster: an ACTIVE crew_assignments row
// names the truck. There is deliberately NO fallback to the custody log —
// inferring "this person drives that truck" from what they happened to
// touch made their authority depend on the day's work rather than on a
// stated fact, and let a crew member with no truck reach another truck's
// load by touching one parcel first. A crew member with no assignment has
// no truck, and therefore no load: the depot puts them on a vehicle before
// they take a parcel.
func CrewVehicle(ctx context.Context, tx db.Tx, actorID int64) (*int64, error) {
	var rosterVehicle *int64
	err := tx.QueryRow(ctx, `
                SELECT vehicle_id
                  FROM crew_assignments
                 WHERE user_id = $1 AND retired_at IS NULL
                 ORDER BY assigned_at DESC, id DESC
                 LIMIT 1`, actorID).Scan(&rosterVehicle)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return rosterVehicle, nil
}

// vehicleExists reports whether the vehicle is an active vehicle of the
// tenant. A dispatch onto a vehicle nobody can drive is a handover that
// never happened, so the registry is the gate.
func vehicleExists(ctx context.Context, tx db.Tx, saccoID, vehicleID int64) (bool, error) {
	var ok bool
	err := tx.QueryRow(ctx, `
                SELECT EXISTS (SELECT 1 FROM vehicles
                                WHERE sacco_id = $1 AND id = $2 AND retired_at IS NULL)`,
		saccoID, vehicleID).Scan(&ok)
	return ok, err
}

// depotExists reports whether the name is a depot of the tenant.
//
// A tenant whose depot registry is EMPTY is not blocked: the registry is
// reference data, and refusing every hand-over because the import has not
// run yet would strand the counter. Once the registry HAS depots, the name
// must be one of them — an invented depot is a place the parcel can never
// arrive at.
func depotExists(ctx context.Context, tx db.Tx, saccoID int64, name string) (bool, error) {
	var total int
	if err := tx.QueryRow(ctx, `
                SELECT count(*) FROM depots
                 WHERE sacco_id = $1 AND retired_at IS NULL`, saccoID).Scan(&total); err != nil {
		return false, err
	}
	if total == 0 {
		return true, nil
	}
	var ok bool
	err := tx.QueryRow(ctx, `
                SELECT EXISTS (SELECT 1 FROM depots
                                WHERE sacco_id = $1 AND retired_at IS NULL
                                  AND lower(btrim(name)) = lower(btrim($2)))`,
		saccoID, name).Scan(&ok)
	return ok, err
}

// MayCrewTouch reports whether a crew member may record an event on a parcel.
// See the file comment for the rules; the only one that needs the database is
// the vehicle comparison.
func MayCrewTouch(ctx context.Context, tx db.Tx, actorID, parcelID int64) (bool, error) {
	myVehicle, err := CrewVehicle(ctx, tx, actorID)
	if err != nil {
		return false, err
	}
	if myVehicle == nil {
		// No truck on the roster and none in the log: this crew member has
		// no load, so there is nothing they may touch.
		return false, nil
	}
	parcelVehicle, err := vehicleOf(ctx, tx, parcelID)
	if err != nil {
		return false, err
	}
	if parcelVehicle == nil {
		// Never dispatched: the parcel is still at the depot, not on a truck.
		return false, nil
	}
	return *myVehicle == *parcelVehicle, nil
}
