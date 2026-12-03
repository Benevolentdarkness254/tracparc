package main

// Session scope endpoints (D17).
//
// The sign-in token names ONE workspace: a SACCO for tenant/platform staff,
// nothing for a customer. These three routes let the client ask what the
// caller belongs to, move the session into another of those workspaces, and —
// for TracPrac's own staff only — list every SACCO on the platform.
//
// Nothing here is a second source of authority: the membership doors
// (user_memberships, platform_staff_role) are the same ones sign-in reads,
// and switching re-derives the role from the membership it lands in. A token
// can never name a SACCO the caller does not belong to.

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

// membershipRow is one SACCO the caller belongs to, with the role they hold
// there. This is what the workspace switcher lists.
type membershipRow struct {
	SACCOID   int64     `json:"sacco_id"`
	SACCOName string    `json:"sacco_name"`
	Role      string    `json:"role"`
	Source    string    `json:"source"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
}

// currentWorkspace says which workspace the presented token names.
type currentWorkspace struct {
	Scope   string `json:"scope"`
	SACCOID int64  `json:"sacco_id,omitempty"`
	Role    string `json:"role"`
}

// membershipsResponse is the switcher's whole state in one round trip:
// every belonging, whether the caller is TracPrac staff, and which one this
// session is currently in.
type membershipsResponse struct {
	Memberships []membershipRow  `json:"memberships"`
	Platform    bool             `json:"platform"`
	Current     currentWorkspace `json:"current"`
}

// myMemberships lists the caller's workspaces.
//
// It reads through the SECURITY DEFINER door rather than the tables: the
// list spans SACCOs the caller may not be able to SELECT from in their
// current tenant transaction, and the door already scopes itself to
// p_user_id. A person with no membership yet (a fresh customer) gets an
// empty list, not an error — that is a valid starting state.
func myMemberships(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		out := membershipsResponse{
			Memberships: make([]membershipRow, 0, 4),
			Current: currentWorkspace{
				Scope:   id.Scope,
				SACCOID: id.SACCOID,
				Role:    id.Role,
			},
		}
		ctx := c.Request.Context()
		err := db.InTx(ctx, pool, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `
                                SELECT sacco_id, sacco_name, role, source, status, created_at
                                FROM user_memberships($1)
                                WHERE status = 'active'
                                ORDER BY sacco_name`, id.UserID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var m membershipRow
				if err := rows.Scan(&m.SACCOID, &m.SACCOName, &m.Role,
					&m.Source, &m.Status, &m.CreatedAt); err != nil {
					return err
				}
				out.Memberships = append(out.Memberships, m)
			}
			if err := rows.Err(); err != nil {
				return err
			}
			// A platform admin may hold no membership at all and still has
			// a workspace — the whole platform. ErrNoRows is simply "not
			// platform staff", not a failure.
			var platformRole string
			qerr := tx.QueryRow(ctx, `SELECT role FROM platform_staff_role($1)`, id.UserID).
				Scan(&platformRole)
			if errors.Is(qerr, pgx.ErrNoRows) {
				return nil
			}
			if qerr != nil {
				return qerr
			}
			out.Platform = true
			if out.Current.Role == "" {
				out.Current.Role = platformRole
			}
			return nil
		})
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, out)
	}
}

// switchWorkspaceRequest names the workspace the client wants next: the
// literal "platform" or a SACCO id.
type switchWorkspaceRequest struct {
	Workspace string `json:"workspace" binding:"required"`
}

// switchWorkspace mints a fresh access token for another workspace.
//
// Only the ACCESS token changes. The refresh token stays as it was, so a
// switched session lives at most one access-token lifetime before refresh
// returns the caller to the sign-in default. That is deliberate: a refresh
// token is a long-lived credential and must not be able to permanently pin
// a session to a tenant the sign-in rules did not choose.
func switchWorkspace(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req switchWorkspaceRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		id := identityOf(c)
		scope, saccoID, role, err := resolveWorkspace(c.Request.Context(), pool, id, req.Workspace)
		if err != nil {
			respondError(c, err, "switch workspace")
			return
		}
		// Carry the step-up clock across the switch: changing workspace is
		// not a re-authentication, so it must not extend or reset suv.
		access, err := auth.IssueAccessSU(id.UserID, saccoID, role, scope, id.OTPVerifiedAt)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"access_token": access,
			"scope":        scope,
			"sacco_id":     saccoID,
			"role":         role,
		})
	}
}

// listPlatformSaccos is the platform admin's tenant picker.
//
// It is the ONE cross-tenant read TracPrac staff get, and it is gated on the
// session scope rather than the role claim so a SACCO roster import could
// never mint it (tech_admin is not importable — D17).
func listPlatformSaccos(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if identityOf(c).Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccos, err := platformSaccos(c.Request.Context(), pool)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		if saccos == nil {
			saccos = []platformSacco{}
		}
		c.JSON(http.StatusOK, gin.H{"saccos": saccos})
	}
}
