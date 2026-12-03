package main

// The crew roster: who drives which truck.
//
// ANCHOR §8 gives crews "transit and handover events, manifests" — and a
// manifest is a list, and a list needs an owner. The depot assigns a crew
// member to a vehicle (D12) and that assignment is what scopes the crew
// member's custody authority (custody.CrewVehicle): a crew member may only
// record events on the parcels that are on THEIR truck.
//
// The assignment is RETIRED, never deleted. Who drove what, and when, is
// evidence about a route, and a route is disputed long after the parcel was
// delivered. One ACTIVE assignment per crew member is enforced by a partial
// unique index in the database, not by this handler.

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/db"
)

// crewAssignment is one row of the roster. A crew member with no vehicle
// still appears — the empty vehicle_id is the signal that the depot has not
// put them on a truck yet, and until it does they have no load to work on.
type crewAssignment struct {
	UserID     int64      `json:"user_id"`
	Name       string     `json:"name"`
	Phone      string     `json:"phone"`
	VehicleID  *int64     `json:"vehicle_id"`
	Plate      *string    `json:"plate"`
	AssignedAt *time.Time `json:"assigned_at"`
}

// listCrewAssignments reads the roster (depot staff and ops managers).
func listCrewAssignments(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "depot_handler" && id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only depot staff and ops managers manage the crew roster"})
			return
		}
		ctx := c.Request.Context()
		out := make([]crewAssignment, 0, 8)
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `
                            SELECT u.id, u.name, u.phone,
                                   ca.vehicle_id, v.plate, ca.assigned_at
                              FROM sacco_memberships m
                              JOIN users u ON u.id = m.user_id
                              JOIN roles r ON r.id = m.role_id
                              LEFT JOIN crew_assignments ca
                                     ON ca.user_id = u.id AND ca.sacco_id = m.sacco_id
                                    AND ca.retired_at IS NULL
                              LEFT JOIN vehicles v
                                     ON v.id = ca.vehicle_id AND v.sacco_id = m.sacco_id
                             WHERE m.sacco_id = $1 AND r.name = 'vehicle_crew'
                               AND m.retired_at IS NULL AND u.retired_at IS NULL
                             ORDER BY u.name`, id.SACCOID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var a crewAssignment
				if err := rows.Scan(&a.UserID, &a.Name, &a.Phone,
					&a.VehicleID, &a.Plate, &a.AssignedAt); err != nil {
					return err
				}
				out = append(out, a)
			}
			return rows.Err()
		})
		if err != nil {
			respondErr(c, err, "crew roster read failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"assignments": out})
	}
}

// assignCrewRequest asks for a crew member to be put on a vehicle. A null
// vehicle_id retires the assignment instead of making one — the depot
// unassigning a driver is a fact too, and it is recorded as one.
type assignCrewRequest struct {
	UserID    int64  `json:"user_id" binding:"required"`
	VehicleID *int64 `json:"vehicle_id"`
}

// assignCrew puts a crew member on a vehicle, or takes them off one.
func assignCrew(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "depot_handler" && id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only depot staff and ops managers manage the crew roster"})
			return
		}
		var req assignCrewRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "user_id is required"})
			return
		}
		ctx := c.Request.Context()
		var assigned crewAssignment
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			// The person must be a crew member of THIS tenant. The role
			// lives on the membership, so "is a crew member here" is a
			// question about the belonging, not about the person.
			var name, phone, role string
			err := tx.QueryRow(ctx, `
                            SELECT u.name, u.phone, r.name
                              FROM sacco_memberships m
                              JOIN users u ON u.id = m.user_id
                              JOIN roles r ON r.id = m.role_id
                             WHERE m.user_id = $1 AND m.sacco_id = $2
                               AND m.retired_at IS NULL AND u.retired_at IS NULL`,
				req.UserID, id.SACCOID).Scan(&name, &phone, &role)
			if errors.Is(err, pgx.ErrNoRows) {
				return &apiError{http.StatusBadRequest, "unknown crew member"}
			}
			if err != nil {
				return err
			}
			if role != "vehicle_crew" {
				return &apiError{http.StatusBadRequest, "that user is not a vehicle crew member"}
			}

			if req.VehicleID == nil {
				if _, err := tx.Exec(ctx, `
                        UPDATE crew_assignments SET retired_at = now()
                         WHERE sacco_id = $1 AND user_id = $2 AND retired_at IS NULL`,
					id.SACCOID, req.UserID); err != nil {
					return err
				}
				assigned = crewAssignment{UserID: req.UserID, Name: name, Phone: phone}
				return nil
			}

			// The vehicle must be an active vehicle of this tenant: a crew
			// member on a ghost truck would have a load nobody can see.
			var plate string
			err = tx.QueryRow(ctx, `
                            SELECT plate FROM vehicles
                             WHERE sacco_id = $1 AND id = $2 AND retired_at IS NULL`,
				id.SACCOID, *req.VehicleID).Scan(&plate)
			if errors.Is(err, pgx.ErrNoRows) {
				return &apiError{http.StatusBadRequest, "unknown vehicle"}
			}
			if err != nil {
				return err
			}

			// Retire the old assignment before making the new one — the
			// partial unique index allows only one ACTIVE row per crew
			// member, so the order matters.
			if _, err := tx.Exec(ctx, `
                        UPDATE crew_assignments SET retired_at = now()
                         WHERE sacco_id = $1 AND user_id = $2 AND retired_at IS NULL`,
				id.SACCOID, req.UserID); err != nil {
				return err
			}
			var assignedAt time.Time
			if err := tx.QueryRow(ctx, `
                            INSERT INTO crew_assignments
                              (sacco_id, user_id, vehicle_id, assigned_by, assigned_at)
                            VALUES ($1, $2, $3, $4, now())
                            RETURNING assigned_at`,
				id.SACCOID, req.UserID, *req.VehicleID, id.UserID).Scan(&assignedAt); err != nil {
				return err
			}
			assigned = crewAssignment{
				UserID:     req.UserID,
				Name:       name,
				Phone:      phone,
				VehicleID:  req.VehicleID,
				Plate:      &plate,
				AssignedAt: &assignedAt,
			}
			return nil
		})
		if err != nil {
			respondErr(c, err, "crew assignment failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"assignment": assigned})
	}
}
