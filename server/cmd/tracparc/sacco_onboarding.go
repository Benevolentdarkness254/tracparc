package main

// onboardSacco creates a tenant and its first ops-manager invitation together:
// onboarding is a platform act, and a tenant nobody can run is a dead tenant.

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

type saccoDirectoryRow struct {
	ID           int64     `json:"id"`
	Name         string    `json:"name"`
	Slug         string    `json:"slug"`
	Tagline      string    `json:"tagline"`
	ContactPhone string    `json:"contact_phone"`
	PublicSignup bool      `json:"public_signup"`
	StaffCount   int64     `json:"staff_count"`
	CreatedAt    time.Time `json:"created_at"`
}

// saccoDirectory is cross-tenant by nature: it reads through the SECURITY
// DEFINER door, not a tenant-scoped query.
func saccoDirectory(ctx context.Context, pool *db.Pool) ([]saccoDirectoryRow, error) {
	var out []saccoDirectoryRow
	err := db.InTx(ctx, pool, func(tx db.Tx) error {
		rows, err := tx.Query(ctx, `
            SELECT id, name, slug, tagline, contact_phone, public_signup, staff_count, created_at
            FROM platform_sacco_directory()`)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var s saccoDirectoryRow
			if err := rows.Scan(&s.ID, &s.Name, &s.Slug, &s.Tagline,
				&s.ContactPhone, &s.PublicSignup, &s.StaffCount, &s.CreatedAt); err != nil {
				return err
			}
			out = append(out, s)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func onboardSacco(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Name         string `json:"name" binding:"required"`
		Slug         string `json:"slug"`
		Tagline      string `json:"tagline"`
		ContactPhone string `json:"contact_phone"`
		// Pointer so an absent field means open and an explicit false survives.
		PublicSignup *bool  `json:"public_signup"`
		AdminName    string `json:"admin_name" binding:"required"`
		AdminPhone   string `json:"admin_phone" binding:"required"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}

		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		name := strings.TrimSpace(req.Name)
		if name == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "the SACCO name is required"})
			return
		}
		if utf8.RuneCountInString(name) > 120 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "the SACCO name is too long (120 characters max)"})
			return
		}
		tagline := strings.TrimSpace(req.Tagline)
		if utf8.RuneCountInString(tagline) > 160 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "the tagline is too long (160 characters max)"})
			return
		}
		contact := strings.TrimSpace(req.ContactPhone)
		if contact != "" && !kenyanPhone.MatchString(contact) {
			c.JSON(http.StatusBadRequest,
				gin.H{"error": "the contact phone must be a Kenyan number (+2547... or +2541...)"})
			return
		}
		adminName := strings.TrimSpace(req.AdminName)
		if adminName == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "the first manager's name is required"})
			return
		}
		adminPhone := strings.TrimSpace(req.AdminPhone)
		if !kenyanPhone.MatchString(adminPhone) {
			c.JSON(http.StatusBadRequest,
				gin.H{"error": "the first manager's phone must be a Kenyan number (+2547... or +2541...)"})
			return
		}
		publicSignup := true
		if req.PublicSignup != nil {
			publicSignup = *req.PublicSignup
		}

		// Only the hash is stored; the link is shown once and sent to the manager.
		token, tokenHash := auth.NewRefreshToken()
		expires := time.Now().Add(7 * 24 * time.Hour)

		var (
			saccoID      int64
			saccoSlug    string
			invitationID int64
			invExpires   time.Time
		)
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(), `
                SELECT sacco_id, sacco_slug, invitation_id, invitation_expires_at
                FROM platform_onboard_sacco($1::text, $2::text, $3::text, $4::text,
                                           $5::boolean, $6::bigint, $7::text, $8::text,
                                           $9::text, $10::timestamptz)`,
				name, strings.TrimSpace(req.Slug), tagline, contact,
				publicSignup, id.UserID, adminPhone, adminName,
				tokenHash, expires).
				Scan(&saccoID, &saccoSlug, &invitationID, &invExpires)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "23505": // unique_violation: the name is taken
					c.JSON(http.StatusConflict,
						gin.H{"error": "a SACCO with that name already exists"})
					return
				case "42501": // insufficient_privilege: the door refused the inviter
					c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
					return
				case "P0002": // no_data_found: the role table is broken
					slog.Error("onboard sacco", "err", err)
					c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
					return
				}
			}
			slog.Error("onboard sacco", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}

		c.JSON(http.StatusCreated, gin.H{
			"sacco": gin.H{
				"id":            saccoID,
				"name":          name,
				"slug":          saccoSlug,
				"tagline":       tagline,
				"contact_phone": contact,
				"public_signup": publicSignup,
			},
			"invitation": gin.H{
				"id":          invitationID,
				"role":        "parcel_ops_manager",
				"phone":       adminPhone,
				"name":        adminName,
				"expires_at":  invExpires,
				"token":       token,
				"accept_path": "/staff/accept?token=" + token,
			},
		})
	}
}
