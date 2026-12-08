package main

// Depot handler locations: depot lat/lon for map pins, and explicit
// depot→handler assignments. Controlled by the depot's SACCO ops manager
// or TracPrac tech_admin (D8, D12, D17, D19).

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// depotLocation is a depot's map position.
type depotLocation struct {
	DepotID   int64     `json:"depot_id"`
	Name      string    `json:"name"`
	Latitude  *float64  `json:"latitude"`
	Longitude *float64  `json:"longitude"`
}

// setDepotLocationRequest is the body for setting a depot's position.
type setDepotLocationRequest struct {
	Latitude  float64 `json:"latitude" binding:"required,gte=-90,lte=90"`
	Longitude float64 `json:"longitude" binding:"required,gte=-180,lte=180"`
	Note      string  `json:"note"`
}

// depotHandlerAssignment is one assignment row for the list view.
type depotHandlerAssignment struct {
	AssignmentID   int64      `json:"assignment_id"`
	HandlerUserID  int64      `json:"handler_user_id"`
	HandlerName    string     `json:"handler_name"`
	HandlerPhone   string     `json:"handler_phone"`
	DepotID        int64      `json:"depot_id"`
	DepotName      string     `json:"depot_name"`
	Latitude       *float64   `json:"latitude"`
	Longitude      *float64   `json:"longitude"`
	AssignedAt     *time.Time `json:"assigned_at"`
	RetiredAt      *time.Time `json:"retired_at"`
	Status         string     `json:"status"`
}

// assignDepotHandlerRequest is the body for assigning a handler to a depot.
type assignDepotHandlerRequest struct {
	HandlerUserID int64  `json:"handler_user_id" binding:"required"`
	DepotID       int64  `json:"depot_id" binding:"required"`
	Note          string `json:"note"`
}

// getDepotLocation returns one depot's lat/lon. Caller must be the depot's
// SACCO ops manager or tech_admin.
func getDepotLocation(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if !canManageDepots(id.Role) {
			c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may view depot locations"})
			return
		}
		depotID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid depot id"})
			return
		}

		ctx := c.Request.Context()
		var loc depotLocation
		err = db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			// Verify the depot belongs to the caller's SACCO (RLS + explicit check).
			var saccoID int64
			err := tx.QueryRow(ctx, `SELECT sacco_id FROM depots WHERE id = $1`, depotID).Scan(&saccoID)
			if errors.Is(err, pgx.ErrNoRows) {
				return &apiError{http.StatusNotFound, "depot not found"}
			}
			if err != nil {
				return err
			}
			if saccoID != id.SACCOID {
				return &apiError{http.StatusForbidden, "that depot is not in your SACCO"}
			}

			var lat, lon *float64
			err = tx.QueryRow(ctx, `SELECT latitude, longitude FROM depots WHERE id = $1`, depotID).
				Scan(&lat, &lon)
			if err != nil {
				return err
			}
			loc = depotLocation{DepotID: depotID, Latitude: lat, Longitude: lon}
			return nil
		})
		if err != nil {
			respondError(c, err, "depot location read failed")
			return
		}
		// Look up the depot name separately (RLS-scoped).
		err = db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `SELECT name FROM depots WHERE id = $1`, depotID).Scan(&loc.Name)
		})
		if err != nil {
			respondError(c, err, "depot name read failed")
			return
		}
		c.JSON(http.StatusOK, loc)
	}
}

// setDepotLocation sets a depot's latitude/longitude. Platform admin or the
// depot's SACCO ops manager.
func setDepotLocation(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if !canManageDepots(id.Role) {
			c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may set depot locations"})
			return
		}
		depotID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid depot id"})
			return
		}

		var req setDepotLocationRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		ctx := c.Request.Context()
		// Verify depot + SACCO membership before the SECURITY DEFINER call.
		var depotSacco int64
		err = db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `SELECT sacco_id FROM depots WHERE id = $1`, depotID).Scan(&depotSacco)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "depot not found"})
			return
		}
		if err != nil {
			respondError(c, err, "depot location verify failed")
			return
		}
		if id.Scope == auth.ScopeTenant && depotSacco != id.SACCOID {
			c.JSON(http.StatusForbidden, gin.H{"error": "that depot is not in your SACCO"})
			return
		}

		var loc depotLocation
		err = db.InTx(ctx, pool, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `
				SELECT depot_id, name, latitude, longitude
				FROM depot_location_set($1::bigint, $2::bigint, $3::double precision, $4::double precision, $5::text)`,
				depotID, id.UserID, req.Latitude, req.Longitude, req.Note).
				Scan(&loc.DepotID, &loc.Name, &loc.Latitude, &loc.Longitude)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "42501":
					c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may set depot locations"})
					return
				case "P0002":
					c.JSON(http.StatusNotFound, gin.H{"error": "depot not found"})
					return
				}
			}
			respondError(c, err, "depot location set failed")
			return
		}
		c.JSON(http.StatusOK, loc)
	}
}

// listDepotHandlerAssignments returns every handler→depot assignment for
// the caller's SACCO (or any SACCO for tech_admin).
func listDepotHandlerAssignments(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if !canManageDepots(id.Role) {
			c.JSON(http.StatusForbidden, gin.H{"error": "only depot staff and ops managers may view depot handler assignments"})
			return
		}

		ctx := c.Request.Context()
		var saccoID int64
		if id.Scope == auth.ScopePlatform {
			// Tech admin: list for a named SACCO (default: first platform SACCO).
			saccoID = id.SACCOID
			if saccoID == 0 {
				saccos, err := platformSaccos(ctx, pool)
				if err != nil {
					respondError(c, err, "depot handler assignments list failed")
					return
				}
				if len(saccos) == 0 {
					c.JSON(http.StatusOK, gin.H{"assignments": []depotHandlerAssignment{}})
					return
				}
				saccoID = saccos[0].ID
			}
		} else {
			saccoID = id.SACCOID
		}

		var out []depotHandlerAssignment
		err := db.InTx(ctx, pool, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `SELECT assignment_id, handler_user_id, handler_name, handler_phone,
				depot_id, depot_name, latitude, longitude, assigned_at, retired_at, status
				FROM platform_depot_handler_assignments_list($1)`, saccoID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var a depotHandlerAssignment
				if err := rows.Scan(&a.AssignmentID, &a.HandlerUserID, &a.HandlerName, &a.HandlerPhone,
					&a.DepotID, &a.DepotName, &a.Latitude, &a.Longitude,
					&a.AssignedAt, &a.RetiredAt, &a.Status); err != nil {
					return err
				}
				out = append(out, a)
			}
			return rows.Err()
		})
		if err != nil {
			respondError(c, err, "depot handler assignments list failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"sacco_id": saccoID, "assignments": out})
	}
}

// assignDepotHandler assigns a depot handler to a depot. One active
// assignment per handler at a time.
func assignDepotHandler(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if !canManageDepots(id.Role) {
			c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may assign depot handlers"})
			return
		}
		var req assignDepotHandlerRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		ctx := c.Request.Context()
		// Verify depot + SACCO membership before the SECURITY DEFINER call.
		var depotSacco int64
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `SELECT sacco_id FROM depots WHERE id = $1`, req.DepotID).Scan(&depotSacco)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "depot not found"})
			return
		}
		if err != nil {
			respondError(c, err, "depot handler assign verify failed")
			return
		}
		if id.Scope == auth.ScopeTenant && depotSacco != id.SACCOID {
			c.JSON(http.StatusForbidden, gin.H{"error": "that depot is not in your SACCO"})
			return
		}

		var a depotHandlerAssignment
		err = db.InTx(ctx, pool, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `
				SELECT assignment_id, handler_user_id, depot_id, status, assigned_at
				FROM depot_handler_assign($1::bigint, $2::bigint, $3::bigint, $4::text)`,
				req.HandlerUserID, req.DepotID, id.UserID, req.Note).
				Scan(&a.AssignmentID, &a.HandlerUserID, &a.DepotID, &a.Status, &a.AssignedAt)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "42501":
					c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may assign depot handlers"})
					return
				case "P0002":
					c.JSON(http.StatusNotFound, gin.H{"error": "depot or handler not found"})
					return
				case "23514":
					if strings.Contains(pgErr.Message, "not a depot handler") {
						c.JSON(http.StatusBadRequest, gin.H{"error": pgErr.Message})
					} else {
						c.JSON(http.StatusForbidden, gin.H{"error": pgErr.Message})
					}
					return
				}
			}
			respondError(c, err, "depot handler assign failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"assignment": a})
	}
}

// retireDepotHandlerAssignment retires (ends) a handler→depot assignment.
func retireDepotHandlerAssignment(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if !canManageDepots(id.Role) {
			c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may retire depot handler assignments"})
			return
		}
		assignmentID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid assignment id"})
			return
		}

		var a depotHandlerAssignment
		ctx := c.Request.Context()
		err = db.InTx(ctx, pool, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `
				SELECT assignment_id, handler_user_id, depot_id, status, retired_at
				FROM depot_handler_retire($1::bigint, $2::bigint, $3::text)`,
				assignmentID, id.UserID, "").
				Scan(&a.AssignmentID, &a.HandlerUserID, &a.DepotID, &a.Status, &a.RetiredAt)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "42501":
					c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may retire depot handler assignments"})
					return
				case "P0002":
					c.JSON(http.StatusNotFound, gin.H{"error": "assignment not found"})
					return
				}
			}
			respondError(c, err, "depot handler retire failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"assignment": a})
	}
}

// reinstateDepotHandlerAssignment reinstates a retired handler→depot assignment.
func reinstateDepotHandlerAssignment(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if !canManageDepots(id.Role) {
			c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may reinstate depot handler assignments"})
			return
		}
		assignmentID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid assignment id"})
			return
		}

		var a depotHandlerAssignment
		ctx := c.Request.Context()
		err = db.InTx(ctx, pool, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `
				SELECT assignment_id, handler_user_id, depot_id, status, assigned_at
				FROM depot_handler_reinstate($1::bigint, $2::bigint, $3::text)`,
				assignmentID, id.UserID, "").
				Scan(&a.AssignmentID, &a.HandlerUserID, &a.DepotID, &a.Status, &a.AssignedAt)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "42501":
					c.JSON(http.StatusForbidden, gin.H{"error": "only the depot's SACCO ops manager or TracPrac tech_admin may reinstate depot handler assignments"})
					return
				case "P0002":
					c.JSON(http.StatusNotFound, gin.H{"error": "assignment not found"})
					return
				}
			}
			respondError(c, err, "depot handler reinstate failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"assignment": a})
	}
}

// canManageDepots reports whether the role may set depot locations and
// manage depot handler assignments: ops manager or tech_admin. Depot
// handlers read their own assignment but do not manage the roster.
func canManageDepots(role string) bool {
	switch role {
	case "parcel_ops_manager", "tech_admin":
		return true
	}
	return false
}
