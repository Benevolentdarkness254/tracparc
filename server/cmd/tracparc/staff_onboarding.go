package main

// Staff onboarding (D19).
//
// A SACCO role is operational authority, so it is never self-served. A
// parcel_ops_manager authorises the roles below them for their own SACCO;
// TracPrac's tech_admin (platform scope, D17) authorises any SACCO role for
// any SACCO. The invitation is a phone-bound, expiring, single-use token and
// acceptance still needs an OTP for that phone.
//
// This file is the HTTP adapter: the tenant-scoped list/revoke/retire/profile
// operations use ordinary RLS transactions, while acceptance goes through the
// two SECURITY DEFINER doors in migration 000015 because an invitee has no
// session and no tenant.

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
	"tracparc/server/internal/notify"
)

// staffRolesForScope is the closed set of roles an administrator may invite.
//
// tech_admin is never here: TracPrac provisions its own staff, and a SACCO
// must not be able to create a platform administrator. customer is not here
// either: customers join themselves (D18). An ops manager may not grant
// parcel_ops_manager — nobody grants a peer role.
func staffRolesForScope(scope string) map[string]bool {
	if scope == auth.ScopePlatform {
		return map[string]bool{
			"depot_handler":      true,
			"vehicle_crew":       true,
			"observer":           true,
			"parcel_ops_manager": true,
		}
	}
	return map[string]bool{
		"depot_handler": true,
		"vehicle_crew":  true,
		"observer":      true,
	}
}

// staffAdminTarget resolves which SACCO the caller may administer.
//
// A tenant session may only touch its own SACCO and must be an ops manager.
// A platform session may name any SACCO (the UI's tenant picker); omitting it
// uses the token's active tenant.
func staffAdminTarget(c *gin.Context, id identity, requested int64) (int64, bool) {
	if id.Scope == auth.ScopePlatform {
		if requested == 0 {
			requested = id.SACCOID
		}
		return requested, true
	}
	if id.Role != "parcel_ops_manager" {
		c.JSON(http.StatusForbidden, gin.H{"error": "operations manager or TracPrac staff only"})
		return 0, false
	}
	if requested != 0 && requested != id.SACCOID {
		c.JSON(http.StatusForbidden, gin.H{"error": "you may only manage your own SACCO"})
		return 0, false
	}
	return id.SACCOID, true
}

// saccoProfile is the admin view of the public profile plus the signup switch.
type saccoProfile struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	Slug         string `json:"slug"`
	Tagline      string `json:"tagline"`
	ContactPhone string `json:"contact_phone"`
	PublicSignup bool   `json:"public_signup"`
}

const profileColumns = `id, name, slug, tagline, COALESCE(contact_phone, ''), public_signup`

func scanProfile(row pgx.Row) (saccoProfile, error) {
	var p saccoProfile
	err := row.Scan(&p.ID, &p.Name, &p.Slug, &p.Tagline, &p.ContactPhone, &p.PublicSignup)
	return p, err
}

// getSaccoProfile feeds the admin profile editor. It is tenant-scoped by RLS;
// a platform caller names the SACCO it is currently working in.
func getSaccoProfile(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		saccoID, ok := staffAdminTarget(c, id, parseQueryInt(c, "sacco_id"))
		if !ok {
			return
		}
		var profile saccoProfile
		err := db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			var err error
			profile, err = scanProfile(tx.QueryRow(c.Request.Context(),
				`SELECT `+profileColumns+` FROM saccos WHERE id = $1`, saccoID))
			return err
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
			return
		}
		if err != nil {
			respondError(c, err, "sacco profile")
			return
		}
		c.JSON(http.StatusOK, profile)
	}
}

// putSaccoProfile edits the public face of the SACCO. The slug is stable and
// deliberately not editable here: it is printed on QR codes and published
// links, so changing it is a redirect problem, not a profile field.
func putSaccoProfile(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Name         string `json:"name" binding:"required"`
		Tagline      string `json:"tagline"`
		ContactPhone string `json:"contact_phone"`
		PublicSignup bool   `json:"public_signup"`
		SACCOID      int64  `json:"sacco_id"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		name := strings.TrimSpace(req.Name)
		if name == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "name is required"})
			return
		}
		if len([]rune(name)) > 120 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "name is too long"})
			return
		}
		tagline := strings.TrimSpace(req.Tagline)
		if len([]rune(tagline)) > 160 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "tagline is too long"})
			return
		}
		contact := strings.TrimSpace(req.ContactPhone)
		if contact != "" && !kenyanPhone.MatchString(contact) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "contact phone must be E.164 Kenya (+254…)"})
			return
		}
		saccoID, ok := staffAdminTarget(c, id, req.SACCOID)
		if !ok {
			return
		}

		var profile saccoProfile
		err := db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			var err error
			profile, err = scanProfile(tx.QueryRow(c.Request.Context(), `
				UPDATE saccos
				   SET name = $2,
				       tagline = $3,
				       contact_phone = NULLIF($4, ''),
				       public_signup = $5
				 WHERE id = $1
				RETURNING `+profileColumns,
				saccoID, name, tagline, contact, req.PublicSignup))
			return err
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
			return
		}
		if err != nil {
			respondError(c, err, "sacco profile update")
			return
		}
		c.JSON(http.StatusOK, profile)
	}
}

// getOnboardingLink is the QR/link payload an ops manager shows at the
// counter: the public slug is the address, and the path is what a web front
// end (or a deep link) turns into a full URL.
func getOnboardingLink(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		saccoID, ok := staffAdminTarget(c, id, parseQueryInt(c, "sacco_id"))
		if !ok {
			return
		}
		var name, slug string
		var public bool
		err := db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(),
				`SELECT name, slug, public_signup FROM saccos WHERE id = $1`, saccoID).
				Scan(&name, &slug, &public)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
			return
		}
		if err != nil {
			respondError(c, err, "onboarding link")
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"sacco_id":      saccoID,
			"name":          name,
			"slug":          slug,
			"path":          "/s/" + slug,
			"public_signup": public,
		})
	}
}

// invitationInfo is one invitation as the admin list and the public
// acceptance flow see it.
type invitationInfo struct {
	ID         int64      `json:"id"`
	SACCOID    int64      `json:"sacco_id,omitempty"`
	SACCOName  string     `json:"sacco_name,omitempty"`
	Phone      string     `json:"phone"`
	Name       string     `json:"name"`
	Role       string     `json:"role"`
	CreatedAt  time.Time  `json:"created_at,omitempty"`
	ExpiresAt  time.Time  `json:"expires_at"`
	AcceptedAt *time.Time `json:"accepted_at,omitempty"`
	RevokedAt  *time.Time `json:"revoked_at,omitempty"`
}

func (i invitationInfo) status() string {
	switch {
	case i.AcceptedAt != nil:
		return "accepted"
	case i.RevokedAt != nil:
		return "revoked"
	case time.Now().After(i.ExpiresAt):
		return "expired"
	default:
		return "pending"
	}
}

// lookupInvitation reads one invitation through the anonymous door. The
// token hash is the capability; the phone stays server-side.
func lookupInvitation(ctx context.Context, pool *db.Pool, token string) (invitationInfo, error) {
	var inv invitationInfo
	err := db.InTx(ctx, pool, func(tx db.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT id, sacco_id, sacco_name, phone, name, role,
			       expires_at, accepted_at, revoked_at
			FROM staff_invitation_lookup($1)`, auth.Hash(token)).
			Scan(&inv.ID, &inv.SACCOID, &inv.SACCOName, &inv.Phone, &inv.Name,
				&inv.Role, &inv.ExpiresAt, &inv.AcceptedAt, &inv.RevokedAt)
	})
	return inv, err
}

func invitationOpen(inv invitationInfo) bool {
	return inv.AcceptedAt == nil && inv.RevokedAt == nil && time.Now().Before(inv.ExpiresAt)
}

// maskPhone keeps the hint useful ("+2547…678") without printing the whole
// number to a page reached by a forwarded link.
func maskPhone(phone string) string {
	if len(phone) <= 7 {
		return phone
	}
	return phone[:7] + "…" + phone[len(phone)-3:]
}

// createInvitation authorises the grant and stores only the token hash.
func createInvitation(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Phone   string `json:"phone" binding:"required"`
		Name    string `json:"name" binding:"required"`
		Role    string `json:"role" binding:"required"`
		SACCOID int64  `json:"sacco_id"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		name := strings.TrimSpace(req.Name)
		if name == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "name is required"})
			return
		}
		if !kenyanPhone.MatchString(req.Phone) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "phone must be E.164 Kenya (+254…)"})
			return
		}
		if !staffRolesForScope(id.Scope)[req.Role] {
			c.JSON(http.StatusBadRequest, gin.H{"error": "you may not grant that role"})
			return
		}
		saccoID, ok := staffAdminTarget(c, id, req.SACCOID)
		if !ok {
			return
		}

		token, tokenHash := auth.NewRefreshToken()
		expires := time.Now().Add(7 * 24 * time.Hour)
		var invitationID int64
		err := db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			var exists bool
			if err := tx.QueryRow(c.Request.Context(),
				`SELECT EXISTS (SELECT 1 FROM saccos WHERE id = $1)`, saccoID).
				Scan(&exists); err != nil {
				return err
			}
			if !exists {
				return pgx.ErrNoRows
			}
			return tx.QueryRow(c.Request.Context(), `
				INSERT INTO staff_invitations
					(sacco_id, phone, name, role_id, token_hash, invited_by, expires_at)
				SELECT $1, $2, $3, r.id, $4, $5, $6
				FROM roles r WHERE r.name = $7
				RETURNING id`,
				saccoID, req.Phone, name, tokenHash, id.UserID, expires, req.Role).
				Scan(&invitationID)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
			return
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			c.JSON(http.StatusConflict, gin.H{"error": "an invitation is already pending for this phone"})
			return
		}
		if err != nil {
			respondError(c, err, "create invitation")
			return
		}
		c.JSON(http.StatusCreated, gin.H{
			"id":          invitationID,
			"sacco_id":    saccoID,
			"phone":       req.Phone,
			"name":        name,
			"role":        req.Role,
			"expires_at":  expires,
			"token":       token,
			"accept_path": "/staff/accept?token=" + token,
		})
	}
}

// listInvitations is the admin's pending/history table for one SACCO.
func listInvitations(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		saccoID, ok := staffAdminTarget(c, id, parseQueryInt(c, "sacco_id"))
		if !ok {
			return
		}
		out := make([]map[string]any, 0, 16)
		err := db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			rows, err := tx.Query(c.Request.Context(), `
				SELECT i.id, i.phone, i.name, r.name, i.created_at,
				       i.expires_at, i.accepted_at, i.revoked_at, i.accepted_by
				FROM staff_invitations i
				JOIN roles r ON r.id = i.role_id
				WHERE i.sacco_id = $1
				ORDER BY i.created_at DESC
				LIMIT 200`, saccoID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var inv invitationInfo
				// accepted_by is the person the invitation created: the client
				// needs it to retire that membership (retire is by user id).
				var acceptedBy *int64
				if err := rows.Scan(&inv.ID, &inv.Phone, &inv.Name, &inv.Role,
					&inv.CreatedAt, &inv.ExpiresAt, &inv.AcceptedAt, &inv.RevokedAt, &acceptedBy); err != nil {
					return err
				}
				row := map[string]any{
					"id":          inv.ID,
					"phone":       inv.Phone,
					"name":        inv.Name,
					"role":        inv.Role,
					"created_at":  inv.CreatedAt,
					"expires_at":  inv.ExpiresAt,
					"accepted_at": inv.AcceptedAt,
					"revoked_at":  inv.RevokedAt,
					"status":      inv.status(),
				}
				if acceptedBy != nil {
					row["user_id"] = *acceptedBy
				}
				out = append(out, row)
			}
			return rows.Err()
		})
		if err != nil {
			respondError(c, err, "list invitations")
			return
		}
		c.JSON(http.StatusOK, gin.H{"invitations": out})
	}
}

// revokeInvitation retires a pending invitation. Accepted/revoked rows are
// history and cannot be revoked twice (D2: retire, never delete).
func revokeInvitation(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		SACCOID int64 `json:"sacco_id"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		invitationID, err := parsePathID(c, "id")
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid invitation id"})
			return
		}
		var req request
		_ = c.ShouldBindJSON(&req)
		saccoID, ok := staffAdminTarget(c, id, req.SACCOID)
		if !ok {
			return
		}
		var revokedID int64
		err = db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(), `
				UPDATE staff_invitations
				   SET revoked_at = now(), revoked_by = $3
				 WHERE id = $1 AND sacco_id = $2
				   AND accepted_at IS NULL AND revoked_at IS NULL
				RETURNING id`, invitationID, saccoID, id.UserID).Scan(&revokedID)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "pending invitation not found"})
			return
		}
		if err != nil {
			respondError(c, err, "revoke invitation")
			return
		}
		c.JSON(http.StatusOK, gin.H{"id": revokedID, "status": "revoked"})
	}
}

// retireStaff ends a person's belonging at the SACCO (never the global
// identity). An ops manager may retire only the roles below them; a tech
// admin may retire any SACCO role. The membership row stays as history.
func retireStaff(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		SACCOID int64 `json:"sacco_id"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		userID, err := parsePathID(c, "userId")
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid user id"})
			return
		}
		var req request
		_ = c.ShouldBindJSON(&req)
		saccoID, ok := staffAdminTarget(c, id, req.SACCOID)
		if !ok {
			return
		}
		if id.Scope != auth.ScopePlatform && userID == id.UserID {
			c.JSON(http.StatusBadRequest, gin.H{"error": "you cannot retire your own membership"})
			return
		}

		var targetRole string
		err = db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			if err := tx.QueryRow(c.Request.Context(), `
				SELECT r.name
				FROM sacco_memberships m
				JOIN roles r ON r.id = m.role_id
				WHERE m.user_id = $1 AND m.sacco_id = $2 AND m.retired_at IS NULL`,
				userID, saccoID).Scan(&targetRole); err != nil {
				return err
			}
			if id.Scope != auth.ScopePlatform && !staffRolesForScope(auth.ScopeTenant)[targetRole] {
				return errRoleAbove
			}
			if _, err := tx.Exec(c.Request.Context(), `
				UPDATE sacco_memberships
				   SET retired_at = now(), status = 'retired'
				 WHERE user_id = $1 AND sacco_id = $2 AND retired_at IS NULL`,
				userID, saccoID); err != nil {
				return err
			}
			// The crew roster row is the operational view of the same
			// belonging; leaving it active would keep a retired person in
			// vehicle pickers (D12).
			_, err := tx.Exec(c.Request.Context(), `
				UPDATE crew_members SET retired_at = now()
				 WHERE sacco_id = $1 AND user_id = $2 AND retired_at IS NULL`,
				saccoID, userID)
			return err
		})
		if errors.Is(err, errRoleAbove) {
			c.JSON(http.StatusForbidden, gin.H{"error": "you may not retire that role"})
			return
		}
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "active staff member not found"})
			return
		}
		if err != nil {
			respondError(c, err, "retire staff")
			return
		}
		c.JSON(http.StatusOK, gin.H{"user_id": userID, "role": targetRole, "retired": true})
	}
}

var errRoleAbove = errors.New("role above caller")

// parseQueryInt reads an optional numeric query parameter; a missing or
// malformed value is 0 ("not named"), which the caller treats as the
// session's own SACCO.
func parseQueryInt(c *gin.Context, key string) int64 {
	n, err := strconv.ParseInt(c.Query(key), 10, 64)
	if err != nil {
		return 0
	}
	return n
}

// parsePathID reads a required numeric path parameter.
func parsePathID(c *gin.Context, key string) (int64, error) {
	return strconv.ParseInt(c.Param(key), 10, 64)
}

// staffInvitationOtp sends the acceptance code to the INVITATION's phone.
// The token proves the caller holds the link; the OTP still proves the phone
// is the invitee's, so a forwarded link is not enough.
func staffInvitationOtp(pool *db.Pool, devAuth, exposeOTP bool, sender notify.Sender) gin.HandlerFunc {
	type request struct {
		Token string `json:"token" binding:"required"`
	}
	return func(c *gin.Context) {
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		inv, err := lookupInvitation(c.Request.Context(), pool, req.Token)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && !invitationOpen(inv)) {
			c.JSON(http.StatusNotFound, gin.H{"error": "invitation not found"})
			return
		}
		if err != nil {
			respondError(c, err, "invitation lookup")
			return
		}
		plain, err := issueOtp(c.Request.Context(), pool, inv.Phone, "invitation")
		if errors.Is(err, pgx.ErrNoRows) {
			c.Header("Retry-After", "60")
			c.JSON(http.StatusTooManyRequests, gin.H{"error": "too many codes requested — try again shortly"})
			return
		}
		if err != nil {
			respondError(c, err, "invitation otp")
			return
		}
		if sender != nil {
			body := "TracPrac: your staff invitation code is " + plain + " (expires in 5 minutes)"
			if err := sender.Send(c.Request.Context(), "sms", inv.Phone, body); err != nil {
				// Never leak the code; the invitee can request another.
				slog.Error("invitation otp sms", "phone", inv.Phone, "err", err)
			}
		}
		if devAuth || exposeOTP {
			slog.Info("invitation otp issued", "phone", inv.Phone, "code", plain)
		} else {
			slog.Info("invitation otp issued", "phone", inv.Phone)
		}
		c.JSON(http.StatusAccepted, gin.H{
			"status":     "code sent",
			"phone_hint": maskPhone(inv.Phone),
			"sacco_name": inv.SACCOName,
			"role":       inv.Role,
		})
	}
}

// staffInvitationAccept spends the invitation code and creates/updates the
// belonging. It re-reads the invitation inside the same transaction as the
// door, so revoking or accepting concurrently cannot race the grant.
func staffInvitationAccept(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Token string `json:"token" binding:"required"`
		Code  string `json:"code"  binding:"required,len=6,numeric"`
	}
	return func(c *gin.Context) {
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		inv, err := lookupInvitation(c.Request.Context(), pool, req.Token)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && !invitationOpen(inv)) {
			c.JSON(http.StatusNotFound, gin.H{"error": "invitation not found"})
			return
		}
		if err != nil {
			respondError(c, err, "invitation lookup")
			return
		}

		const (
			outOK = iota
			outInvalidCode
		)
		outcome := outOK
		var access, refresh, scope, role string
		var saccoID int64
		var created bool

		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			ok, err := consumeOtp(c.Request.Context(), tx, inv.Phone, req.Code, "invitation")
			if err != nil {
				return err
			}
			if !ok {
				outcome = outInvalidCode
				return nil
			}

			var userID int64
			err = tx.QueryRow(c.Request.Context(), `
				SELECT out_user_id, out_sacco_id, out_role, out_created
				FROM staff_invitation_accept($1::text, $2::text)`,
				auth.Hash(req.Token), inv.Name).
				Scan(&userID, &saccoID, &role, &created)
			if err != nil {
				return err
			}

			var loginSacco int64
			var loginRole, loginScope string
			err = tx.QueryRow(c.Request.Context(), `
				SELECT user_id, sacco_id, role, scope
				FROM login_identity($1::text, NULL::bigint)`, inv.Phone).
				Scan(&userID, &loginSacco, &loginRole, &loginScope)
			if err != nil {
				return err
			}
			saccoID, err = sessionWorkspace(c.Request.Context(), pool, loginSacco, loginScope)
			if err != nil {
				return err
			}
			role, scope = loginRole, loginScope

			if _, err := tx.Exec(c.Request.Context(),
				`SELECT auth_touch_otp_verified($1)`, userID); err != nil {
				return err
			}
			plain, hash := auth.NewRefreshToken()
			if _, err := tx.Exec(c.Request.Context(),
				`SELECT auth_store_refresh_token($1, $2, $3)`,
				userID, hash, auth.RefreshTTL.Seconds()); err != nil {
				return err
			}
			refresh = plain
			access, err = auth.IssueAccessSU(userID, saccoID, role, scope, time.Now())
			return err
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && (pgErr.Code == "P0002" || pgErr.Code == "23514") {
				respondOnboardingError(c, err)
				return
			}
			respondError(c, err, "staff invitation accept")
			return
		}
		if outcome == outInvalidCode {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid code"})
			return
		}
		status := http.StatusOK
		if created {
			status = http.StatusCreated
		}
		c.JSON(status, gin.H{
			"access_token":  access,
			"refresh_token": refresh,
			"scope":         scope,
			"sacco_id":      saccoID,
			"role":          role,
			"created":       created,
		})
	}
}
