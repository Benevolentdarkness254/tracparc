package main

// The account area and the technical issue queue.
//
// A signed-in user sees their own details (the avatar and the account screen)
// and can tell the technical team that something is wrong: the app is broken,
// sync will not complete, or the data on screen is not the data the server
// holds.
//
// An issue report is NOT a custody record. It never enters the parcel event
// log, so it cannot move a parcel's derived status — it is a separate
// append-only log, tenant-scoped like every other operational table. The
// report names a person, never a contact address: the reporter's phone is
// not copied into the row.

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

// Limits on what a report may carry. The subject is a headline and the
// details are a description; a report longer than this is not a bug report,
// it is a file upload, and there is nowhere to put one.
const (
	maxIssueSubjectLen = 200
	maxIssueDetailsLen = 4000
)

// myProfileResponse is the caller's own account details. The client draws
// the avatar and names who is signed in from this.
type myProfileResponse struct {
	UserID  int64  `json:"user_id"`
	Name    string `json:"name"`
	Phone   string `json:"phone"`
	Role    string `json:"role"`
	SACCOID int64  `json:"sacco_id"`
	// Scope tells the client which world this session acts in (D17): the
	// account area needs it to render the right navigation — a customer
	// gets the network view, SACCO staff the tenant view, TracPrac staff
	// the platform switcher.
	Scope string `json:"scope"`
}

// myProfile returns the caller's own account details.
//
// Any authenticated role may ask: this is the account area, not a staff
// view. The role comes from the identity (the session's claim) rather than a
// second read of the user row — it is the same fact the authorization checks
// already used.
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
		// users is tenant-scoped under RLS, so the read runs inside the
		// caller's tenant transaction. A customer belongs to several
		// SACCOs and their own row shows at each of them, so the walk
		// stops at the first one that does.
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

// issueReportRequest is what the report form sends.
type issueReportRequest struct {
	Category   string `json:"category"`
	Subject    string `json:"subject"`
	Details    string `json:"details"`
	AppVersion string `json:"app_version"`
	Device     string `json:"device"`
}

// issueReportCreated is the acknowledgement: enough for the client to show
// "we have it" and to file the report under its own id.
type issueReportCreated struct {
	ID        int64     `json:"id"`
	CreatedAt time.Time `json:"created_at"`
}

// postIssueReport records a technical problem.
//
// Any authenticated role may file one: the person who hit the bug is the
// person who knows what happened, and refusing a customer's report because
// they are a customer would throw away the most useful signal the app has.
//
// The report is append-only — there is no update and no delete — and it
// never touches the custody log.
func postIssueReport(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		var req issueReportRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
			return
		}
		// The category is a closed set: the technical team triages by it,
		// so a free-text category would be a category nobody triages.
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
		// The app version and the device are context for the triage, not the
		// report: both are optional, and "not said" is stored as NULL.
		appVersion := optionalText(req.AppVersion)
		device := optionalText(req.Device)

		ctx := c.Request.Context()
		// The report belongs to ONE SACCO: the one the caller is acting
		// in. A customer belongs to several, so the first membership
		// names the tenant the report is filed under.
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

// issueReportRow is one report as the technical team reads it.
type issueReportRow struct {
	ID         int64     `json:"id"`
	Category   string    `json:"category"`
	Subject    string    `json:"subject"`
	Details    string    `json:"details"`
	AppVersion *string   `json:"app_version"`
	Device     *string   `json:"device"`
	CreatedAt  time.Time `json:"created_at"`
	UserID     int64     `json:"user_id"`
	// ReporterName comes from a LEFT JOIN: a user who has since retired
	// must not hide the report they filed while they were still here.
	ReporterName string `json:"reporter_name"`
}

// listIssueReports is the technical queue: every issue report the tenant's
// users filed, newest first.
//
// Only the technical administrators and the parcel operations manager read
// it. A customer may file a report, but the queue holds other people's
// descriptions of what went wrong on their phones — it is not theirs to
// browse.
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

// optionalText trims an optional field and turns "nothing was said" into
// NULL, so the row records "we do not know the version" rather than "the
// version is the empty string".
func optionalText(s string) *string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return &s
}
