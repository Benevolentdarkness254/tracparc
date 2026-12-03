package main

// The account area and the technical issue queue. An issue report is never a
// custody record: it is a separate append-only, tenant-scoped log.

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/db"
)

// Report length caps; a longer report is a file upload, not a bug report.
const (
	maxIssueSubjectLen = 200
	maxIssueDetailsLen = 4000
)

// myProfileResponse is the caller's own account details.
type myProfileResponse struct {
	UserID  int64  `json:"user_id"`
	Name    string `json:"name"`
	Phone   string `json:"phone"`
	Role    string `json:"role"`
	SACCOID int64  `json:"sacco_id"`
	// Scope tells the client which world this session acts in (D17).
	Scope string `json:"scope"`
}

// myProfile returns the caller's own account details; any authenticated role
// may ask.
func myProfile(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		profile := myProfileResponse{
			UserID:  id.UserID,
			Role:    id.Role,
			SACCOID: id.SACCOID,
			Scope:   id.Scope,
		}
		ctx := c.Request.Context()
		// users is tenant-scoped under RLS, so the read runs inside the tenant
		// transaction; a customer's row shows at each of their SACCOs.
		found := false
		err := forEachCallerSacco(ctx, pool, id, func(tx db.Tx, _ int64) error {
			var userID int64
			var name, phone string
			err := tx.QueryRow(ctx, `
                                SELECT id, name, phone
                                  FROM users
                                 WHERE id = $1`, id.UserID).
				Scan(&userID, &name, &phone)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			if err != nil {
				return err
			}
			profile.UserID, profile.Name, profile.Phone = userID, name, phone
			found = true
			return errStopWalk
		})
		if !found {
			c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
			return
		}
		if err != nil {
			slog.Error("my profile", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, profile)
	}
}

type issueReportRequest struct {
	Category   string `json:"category"`
	Subject    string `json:"subject"`
	Details    string `json:"details"`
	AppVersion string `json:"app_version"`
	Device     string `json:"device"`
}

// issueReportCreated is the acknowledgement carrying the new report's id.
type issueReportCreated struct {
	ID        int64     `json:"id"`
	CreatedAt time.Time `json:"created_at"`
}

// postIssueReport records a technical problem. Any authenticated role may file
// one; the report is append-only and never touches the custody log.
func postIssueReport(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		var req issueReportRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
			return
		}
		// The category is a closed set because the technical team triages by it.
		category := strings.TrimSpace(req.Category)
		switch category {
		case "bug", "network", "data", "other":
		default:
			c.JSON(http.StatusBadRequest, gin.H{"error": "category must be bug, network, data or other"})
			return
		}
		subject := strings.TrimSpace(req.Subject)
		if subject == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "subject is required"})
			return
		}
		if utf8.RuneCountInString(subject) > maxIssueSubjectLen {
			c.JSON(http.StatusBadRequest, gin.H{"error": "subject must be at most 200 characters"})
			return
		}
		details := strings.TrimSpace(req.Details)
		if details == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "details are required"})
			return
		}
		if utf8.RuneCountInString(details) > maxIssueDetailsLen {
			c.JSON(http.StatusBadRequest, gin.H{"error": "details must be at most 4000 characters"})
			return
		}
		// App version and device are optional triage context; not said is stored as
		// NULL.
		appVersion := optionalText(req.AppVersion)
		device := optionalText(req.Device)

		ctx := c.Request.Context()
		// The report belongs to one tenant: the first membership for a customer.
		saccoID, err := primarySacco(ctx, pool, id)
		if err != nil {
			slog.Error("issue report", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		if saccoID == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "join a SACCO before filing a report"})
			return
		}
		var created issueReportCreated
		err = db.WithTx(ctx, pool, saccoID, func(tx db.Tx) error {
			return tx.QueryRow(ctx, `
                                INSERT INTO issue_reports
                                  (sacco_id, user_id, category, subject, details,
                                   app_version, device)
                                VALUES ($1, $2, $3, $4, $5, $6, $7)
                                RETURNING id, created_at`,
				saccoID, id.UserID, category, subject, details,
				appVersion, device).
				Scan(&created.ID, &created.CreatedAt)
		})
		if err != nil {
			slog.Error("issue report", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusCreated, created)
	}
}

type issueReportRow struct {
	ID         int64     `json:"id"`
	Category   string    `json:"category"`
	Subject    string    `json:"subject"`
	Details    string    `json:"details"`
	AppVersion *string   `json:"app_version"`
	Device     *string   `json:"device"`
	CreatedAt  time.Time `json:"created_at"`
	UserID     int64     `json:"user_id"`
	// ReporterName comes from a LEFT JOIN so a retired user's report still shows.
	ReporterName string `json:"reporter_name"`
}

// listIssueReports is the technical queue, newest first; only tech admins and
// ops managers read it.
func listIssueReports(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "tech_admin" && id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only technical administrators and ops managers read issue reports"})
			return
		}
		ctx := c.Request.Context()
		out := make([]issueReportRow, 0, 8)
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `
                                SELECT ir.id, ir.category, ir.subject, ir.details,
                                       ir.app_version, ir.device, ir.created_at,
                                       ir.user_id, COALESCE(u.name, '')
                                  FROM issue_reports ir
                                  LEFT JOIN sacco_memberships m
                                         ON m.user_id = ir.user_id AND m.sacco_id = ir.sacco_id
                                        AND m.retired_at IS NULL
                                  LEFT JOIN users u ON u.id = ir.user_id
                                 ORDER BY ir.created_at DESC, ir.id DESC`)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r issueReportRow
				if err := rows.Scan(&r.ID, &r.Category, &r.Subject, &r.Details,
					&r.AppVersion, &r.Device, &r.CreatedAt, &r.UserID,
					&r.ReporterName); err != nil {
					return err
				}
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			slog.Error("issue reports", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"reports": out})
	}
}

// optionalText stores "not said" as NULL, not an empty string.
func optionalText(s string) *string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return &s
}
