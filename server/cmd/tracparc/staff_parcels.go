package main

// Staff-scoped parcel views.
//
// ANCHOR §8 splits the work: a depot handler works with the parcels waiting
// at the counter, a vehicle crew member works with the parcels on their
// vehicle. Neither sees the whole SACCO — that widening lives in
// GET /v1/my/parcels and exists so a depot handler can find the parcel they
// registered for a customer, not so a crew member can browse the network.
//
// The registry carries no staff→depot or staff→vehicle link, so the scope is
// read from the custody log: the dispatched event is the hand-over, and the
// derived status says where the parcel is now.

import (
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"tracparc/server/internal/custody"
	"tracparc/server/internal/db"
)

// staffParcel is one row of a staff parcel list.
type staffParcel struct {
	ID          int64      `json:"id"`
	Code        string     `json:"code"`
	Status      string     `json:"status"`
	LastEvent   string     `json:"last_event"`
	LastEventAt *time.Time `json:"last_event_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	VehicleID   *int64     `json:"vehicle_id,omitempty"`
}

// vehicleParcels lists the parcels on the caller's vehicle (crew only).
//
// A parcel is on board when it is still with the vehicle or in transit, and
// when it reached that vehicle through a dispatch. The crew member's own
// vehicle comes from the roster (custody.CrewVehicle): the depot put them
// on that truck, and only that truck's load is theirs. A crew member with no
// assignment has no truck, so nothing is on board.
func vehicleParcels(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "vehicle_crew" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only vehicle crew list vehicle parcels"})
			return
		}
		ctx := c.Request.Context()
		out := make([]staffParcel, 0, 8)
		var vehicleID *int64
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			vid, err := custody.CrewVehicle(ctx, tx, id.UserID)
			if err != nil {
				return err
			}
			vehicleID = vid
			// No truck on the roster and none in the log: there is no load
			// to show. The sentinel never matches a vehicle id.
			sentinel := int64(-1)
			if vid != nil {
				sentinel = *vid
			}
			rows, err := tx.Query(ctx, `
                            SELECT p.id, p.code, ps.status,
                                   COALESCE(ps.last_event, ''), ps.last_event_at, p.created_at,
                                   CASE WHEN $1::bigint > 0 THEN $1::bigint END
                              FROM parcels p
                              JOIN parcel_status ps ON ps.parcel_id = p.id
                             WHERE ps.status IN ('with_vehicle','in_transit')
                               AND COALESCE((SELECT CASE WHEN d.payload->>'vehicle_id' ~ '^[0-9]+$'
                                                          THEN (d.payload->>'vehicle_id')::bigint END
                                                    FROM custody_events d
                                                   WHERE d.parcel_id = p.id AND d.event_type = 'dispatched'
                                                   ORDER BY d.received_at DESC, d.id DESC
                                                   LIMIT 1), -1) = $1
                             ORDER BY p.created_at DESC, p.id DESC`, sentinel)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r staffParcel
				if err := rows.Scan(&r.ID, &r.Code, &r.Status, &r.LastEvent,
					&r.LastEventAt, &r.CreatedAt, &r.VehicleID); err != nil {
					return err
				}
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			slog.Error("vehicle parcels", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"vehicle_id": vehicleID, "parcels": out})
	}
}

// depotParcels lists the parcels waiting in the depot network: registered
// (price, payment and ID still to do at the counter) or arrived (waiting for
// the owner's release code). Anything on a vehicle or already delivered is
// not a depot parcel any more.
func depotParcels(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "depot_handler" && id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only depot staff list depot parcels"})
			return
		}
		ctx := c.Request.Context()
		out := make([]staffParcel, 0, 8)
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `
                            SELECT p.id, p.code, ps.status,
                                   COALESCE(ps.last_event, ''), ps.last_event_at, p.created_at
                              FROM parcels p
                              JOIN parcel_status ps ON ps.parcel_id = p.id
                             WHERE ps.status IN ('registered','at_depot')
                             ORDER BY p.created_at DESC, p.id DESC`)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r staffParcel
				if err := rows.Scan(&r.ID, &r.Code, &r.Status, &r.LastEvent,
					&r.LastEventAt, &r.CreatedAt); err != nil {
					return err
				}
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			slog.Error("depot parcels", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"parcels": out})
	}
}

// manifestParcel is one row of a vehicle manifest.
type manifestParcel struct {
	ID               int64      `json:"id"`
	Code             string     `json:"code"`
	LastHandoffDepot *string    `json:"last_handoff_depot,omitempty"`
	LastHandoffAt    *time.Time `json:"last_handoff_at,omitempty"`
}

// vehicleManifest lists what is on one vehicle (depot staff and ops).
//
// The manifest is DERIVED from the custody log, never stored: a parcel rides
// the vehicle its dispatch named until it is released. The depot needs it
// before loading more onto a truck — the manifest is what tells them the
// truck is already carrying half the route.
func vehicleManifest(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "depot_handler" && id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only depot staff and ops managers read vehicle manifests"})
			return
		}
		vehicleID, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid vehicle id"})
			return
		}
		ctx := c.Request.Context()
		out := make([]manifestParcel, 0, 8)
		err = db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `
                            SELECT parcel_id, code, last_handoff_depot, last_handoff_at
                              FROM vehicle_manifest
                             WHERE sacco_id = $1 AND vehicle_id = $2
                             ORDER BY last_handoff_at DESC NULLS LAST, code`, id.SACCOID, vehicleID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var m manifestParcel
				if err := rows.Scan(&m.ID, &m.Code, &m.LastHandoffDepot, &m.LastHandoffAt); err != nil {
					return err
				}
				out = append(out, m)
			}
			return rows.Err()
		})
		if err != nil {
			respondErr(c, err, "vehicle manifest read failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"vehicle_id": vehicleID, "parcels": out})
	}
}
