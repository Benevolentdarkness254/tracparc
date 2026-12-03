package custody

// Vehicle scope for crews: the crew_assignments roster is the only source of the
// truck, and a crew member may only touch parcels on their own truck. Inferring
// the truck from the custody log is too weak to be an authority.

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/db"
)

// vehicleOf returns the vehicle of the most recent dispatch, or nil.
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

// CrewVehicle reads the truck from the active crew_assignments row only. There is
// deliberately no fallback to the custody log, which is not an authority.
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

// vehicleExists gates a dispatch to an active vehicle of the tenant.
func vehicleExists(ctx context.Context, tx db.Tx, saccoID, vehicleID int64) (bool, error) {
	var ok bool
	err := tx.QueryRow(ctx, `
                SELECT EXISTS (SELECT 1 FROM vehicles
                                WHERE sacco_id = $1 AND id = $2 AND retired_at IS NULL)`,
		saccoID, vehicleID).Scan(&ok)
	return ok, err
}

// depotExists: an empty depot registry does not block hand-overs (reference data
// may not be imported yet); once it has depots, the name must be one of them.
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

// MayCrewTouch: only the vehicle comparison needs the database.
func MayCrewTouch(ctx context.Context, tx db.Tx, actorID, parcelID int64) (bool, error) {
	myVehicle, err := CrewVehicle(ctx, tx, actorID)
	if err != nil {
		return false, err
	}
	if myVehicle == nil {
		return false, nil
	}
	parcelVehicle, err := vehicleOf(ctx, tx, parcelID)
	if err != nil {
		return false, err
	}
	if parcelVehicle == nil {
		return false, nil
	}
	return *myVehicle == *parcelVehicle, nil
}
