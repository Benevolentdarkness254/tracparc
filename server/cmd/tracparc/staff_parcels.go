package main

// Staff-scoped parcel views: depot staff see counter parcels, crew see their
// own truck's load. Both are read through the derived status, never a stored field.

import (
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"tracparc/server/internal/custody"
	"tracparc/server/internal/db"
)

type staffParcel struct {
	ID          int64      `json:"id"`
	Code        string     `json:"code"`
	Status      string     `json:"status"`
	LastEvent   string     `json:"last_event"`
	LastEventAt *time.Time `json:"last_event_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	VehicleID   *int64     `json:"vehicle_id,omitempty"`
}

// vehicleParcels lists the caller's load: on board means the derived status is
// with_vehicle or in_transit and the last dispatch named the member's vehicle
// (custody.CrewVehicle).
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
			// No truck means no load; the sentinel never matches a vehicle id.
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

// depotParcels lists the counter work: registered or arrived parcels only.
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

type manifestParcel struct {
	ID               int64      `json:"id"`
	Code             string     `json:"code"`
	LastHandoffDepot *string    `json:"last_handoff_depot,omitempty"`
	LastHandoffAt    *time.Time `json:"last_handoff_at,omitempty"`
}

// vehicleManifest is DERIVED from the custody log, never stored.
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
