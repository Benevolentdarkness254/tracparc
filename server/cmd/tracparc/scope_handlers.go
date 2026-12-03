package main

// Session scope endpoints: read the caller's workspaces, switch into one, and
// list every tenant (platform staff only). Switching re-derives the role from
// the membership, so a token can never name a SACCO the caller does not belong to.

import (
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

type membershipRow struct {
	SACCOID   int64     `json:"sacco_id"`
	SACCOName string    `json:"sacco_name"`
	Role      string    `json:"role"`
	Source    string    `json:"source"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
}

type currentWorkspace struct {
	Scope   string `json:"scope"`
	SACCOID int64  `json:"sacco_id,omitempty"`
	Role    string `json:"role"`
}

type membershipsResponse struct {
	Memberships []membershipRow  `json:"memberships"`
	Platform    bool             `json:"platform"`
	Current     currentWorkspace `json:"current"`
}

// myMemberships reads through the SECURITY DEFINER door, which scopes itself to
// p_user_id. No membership yet (a fresh customer) is an empty list, not an error.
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
			// ErrNoRows means not platform staff, not a failure.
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

// switchWorkspaceRequest names the next workspace: "platform" or a SACCO id.
type switchWorkspaceRequest struct {
	Workspace string `json:"workspace" binding:"required"`
}

// switchWorkspace mints a fresh access token for another workspace. Only the
// access token changes: the refresh token must not pin a session to a tenant
// the sign-in rules did not choose.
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
		// The working tenant belongs to the person, not the token (D22).
		if _, err := pool.Exec(c.Request.Context(),
			`SELECT auth_set_workspace($1, $2, $3)`, id.UserID, scope, saccoID); err != nil {
			respondError(c, err, "switch workspace")
			return
		}
		slog.Info("workspace switch",
			"user", id.UserID, "from_sacco", id.SACCOID, "to_sacco", saccoID, "scope", scope)
		// Not a re-authentication: the step-up clock must not move.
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

// listPlatformSaccos is the ONE cross-tenant read TracPrac staff get, gated on
// session scope so a SACCO roster import could never mint it.
func listPlatformSaccos(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if identityOf(c).Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccos, err := saccoDirectory(c.Request.Context(), pool)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		if saccos == nil {
			saccos = []saccoDirectoryRow{}
		}
		c.JSON(http.StatusOK, gin.H{"saccos": saccos})
	}
}
