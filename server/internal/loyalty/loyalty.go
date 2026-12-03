// Package loyalty holds the CRM reward rules: points accrue to the sending customer
// when a parcel is released, and tier derives from delivered parcels in the window.
package loyalty

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/db"
)

// PointsPerDelivery is the default award for one delivered consignment.
const PointsPerDelivery = 10

// WindowDays is the rolling accumulation window for tier qualification.
const WindowDays = 90

// Tier is one rung: the delivered-parcel threshold and its discount.
type Tier struct {
	Tier        string  `json:"tier"`
	MinParcels  int     `json:"min_parcels"`
	DiscountPct float64 `json:"discount_pct"`
}

// DefaultTiers applies when a SACCO has not configured its own (mirrors the client mock).
var DefaultTiers = []Tier{
	{Tier: "standard", MinParcels: 0, DiscountPct: 0},
	{Tier: "silver", MinParcels: 10, DiscountPct: 5},
	{Tier: "gold", MinParcels: 30, DiscountPct: 10},
}

// EffectiveTiers returns the SACCO's active tiers, or the built-in defaults.
func EffectiveTiers(ctx context.Context, tx db.Tx, saccoID int64) ([]Tier, error) {
	rows, err := tx.Query(ctx, `
		SELECT tier, min_parcels, discount_pct
		FROM loyalty_tiers
		WHERE sacco_id = $1 AND retired_at IS NULL
		ORDER BY min_parcels, tier`, saccoID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Tier, 0, 3)
	for rows.Next() {
		var t Tier
		if err := rows.Scan(&t.Tier, &t.MinParcels, &t.DiscountPct); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return DefaultTiers, nil
	}
	return out, nil
}

// TierFor picks the highest rung the count meets; tiers must be ordered by MinParcels
// ascending, and a count below every threshold falls back to standard / 0%.
func TierFor(count int, tiers []Tier) (string, float64) {
	name, discount := "standard", 0.0
	for _, t := range tiers {
		if count >= t.MinParcels {
			name, discount = t.Tier, t.DiscountPct
		}
	}
	return name, discount
}

// NextTier is the rung above the count, for the "parcels to go" progress bar.
func NextTier(count int, tiers []Tier) (name string, minParcels int, ok bool) {
	for _, t := range tiers {
		if t.MinParcels > count {
			return t.Tier, t.MinParcels, true
		}
	}
	return "", 0, false
}

// DeliveredCount counts the customer's own released parcels inside the window;
// parcel_status is derived, status is never read from a stored field.
func DeliveredCount(ctx context.Context, tx db.Tx, phone string) (int, error) {
	var n int
	err := tx.QueryRow(ctx, `
		SELECT count(*)
		FROM parcels p
		JOIN parcel_status ps ON ps.parcel_id = p.id
		WHERE p.sender_phone = $1
		  AND ps.last_event = 'released'
		  AND ps.last_event_at >= now() - make_interval(days => $2)`,
		phone, WindowDays).Scan(&n)
	return n, err
}

// Accrue awards the sending customer inside the custody transaction that appended
// 'released', so the reward is atomic with the delivery. A non-registered sender skips.
func Accrue(ctx context.Context, tx db.Tx, saccoID, parcelID int64) error {
	var senderPhone, code string
	err := tx.QueryRow(ctx,
		`SELECT sender_phone, code FROM parcels WHERE id = $1 AND sacco_id = $2`,
		parcelID, saccoID).Scan(&senderPhone, &code)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}

	var userID int64
	err = tx.QueryRow(ctx,
		`SELECT u.id
		   FROM users u
		   JOIN sacco_memberships m
		     ON m.user_id = u.id AND m.sacco_id = $2 AND m.retired_at IS NULL
		  WHERE u.phone = $1 AND u.retired_at IS NULL`,
		senderPhone, saccoID).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil // sender is not a registered customer; nothing to credit
	}
	if err != nil {
		return err
	}

	// DO UPDATE forces RETURNING on the conflict path, so we always get the id back.
	var accountID int64
	err = tx.QueryRow(ctx, `
		INSERT INTO loyalty_accounts (sacco_id, user_id)
		VALUES ($1, $2)
		ON CONFLICT (sacco_id, user_id) DO UPDATE SET user_id = EXCLUDED.user_id
		RETURNING id`, saccoID, userID).Scan(&accountID)
	if err != nil {
		return err
	}

	// The ledger is append-only: a delta + reason, never an edit.
	if _, err := tx.Exec(ctx, `
		INSERT INTO loyalty_entries (account_id, delta, reason)
		VALUES ($1, $2, $3)`,
		accountID, PointsPerDelivery, "parcel delivered: "+code); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx,
		`UPDATE loyalty_accounts SET points = points + $2 WHERE id = $1`,
		accountID, PointsPerDelivery); err != nil {
		return err
	}

	// Re-derive the tier; the parcel just released is included, so the new tier shows at once.
	count, err := DeliveredCount(ctx, tx, senderPhone)
	if err != nil {
		return err
	}
	tiers, err := EffectiveTiers(ctx, tx, saccoID)
	if err != nil {
		return err
	}
	tier, _ := TierFor(count, tiers)
	_, err = tx.Exec(ctx,
		`UPDATE loyalty_accounts SET tier = $2 WHERE id = $1`, accountID, tier)
	return err
}
