package main

// Public customer onboarding (D18).
//
// A customer is the one role nobody authorises: the person proves the phone
// is theirs with an OTP and joins the SACCO themselves. This file is the
// HTTP adapter around three SECURITY DEFINER doors from migration 000014:
//
//   public_saccos()/public_sacco() — the anonymous directory projection;
//   signup_customer()             — create the identity + customer belonging;
//   join_sacco()                  — add a belonging for an existing customer.
//
// Staff onboarding is NOT here: a SACCO role is operational authority, and
// authority is never self-served (D19, migration 000015).

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

// kenyanPhone mirrors the reference-data validator. Public onboarding is
// Kenya-first (the proposal's pilot), and the OTP delivery address must be a
// number the SMS gateway can reach.
var kenyanPhone = regexp.MustCompile(`^\+254[17][0-9]{8}$`)

// publicSaccoRow is what a SACCO publishes to the anonymous directory. Five
// fields plus the signup switch — no id list, no staff, no rates.
type publicSaccoRow struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	Slug         string `json:"slug"`
	Tagline      string `json:"tagline"`
	ContactPhone string `json:"contact_phone"`
	PublicSignup bool   `json:"public_signup"`
}

// listPublicSaccos is the joinable-SACCO directory: the first screen of the
// public flow, reachable without a session.
func listPublicSaccos(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		out := make([]publicSaccoRow, 0, 8)
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			rows, err := tx.Query(c.Request.Context(), `
				SELECT id, name, slug, tagline, COALESCE(contact_phone, ''), public_signup
				FROM public_saccos()`)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var s publicSaccoRow
				if err := rows.Scan(&s.ID, &s.Name, &s.Slug, &s.Tagline,
					&s.ContactPhone, &s.PublicSignup); err != nil {
					return err
				}
				out = append(out, s)
			}
			return rows.Err()
		})
		if err != nil {
			respondError(c, err, "public saccos")
			return
		}
		c.JSON(http.StatusOK, gin.H{"saccos": out})
	}
}

// getPublicSacco resolves one SACCO by its public slug. A slug is the
// addressable identity of the profile — never a sequential id, so a SACCO
// cannot be enumerated by counting.
func getPublicSacco(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		slug := c.Param("slug")
		var s publicSaccoRow
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(), `
				SELECT id, name, slug, tagline, COALESCE(contact_phone, ''), public_signup
				FROM public_sacco($1)`, slug).
				Scan(&s.ID, &s.Name, &s.Slug, &s.Tagline, &s.ContactPhone, &s.PublicSignup)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
			return
		}
		if err != nil {
			respondError(c, err, "public sacco")
			return
		}
		c.JSON(http.StatusOK, s)
	}
}

// joinSacco adds a belonging for an already signed-in CUSTOMER. It exists
// for the "join another SACCO" action in the app; the first belonging is
// normally created by signing up or by the first parcel (writeSacco).
//
// Only a network session may call it: a tenant token is locked to one SACCO,
// and adding a second belonging behind its back would be invisible to that
// session until it signs in again. A staff member who wants to be a customer
// somewhere else can sign in as a customer with the same phone.
func joinSacco(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		SACCOID int64 `json:"sacco_id" binding:"required"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopeNetwork {
			c.JSON(http.StatusForbidden, gin.H{"error": "customer sessions only"})
			return
		}
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		var saccoID int64
		var role string
		var created bool
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(),
				`SELECT sacco_id, role, created FROM join_sacco($1::bigint, $2::bigint, 'self_join')`,
				id.UserID, req.SACCOID).Scan(&saccoID, &role, &created)
		})
		if err != nil {
			respondOnboardingError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"sacco_id": saccoID,
			"role":     role,
			"created":  created,
		})
	}
}

// signupVerify spends a signup OTP, creates the person and their customer
// belonging, and mints the session in one transaction.
//
// The order matters: the code is consumed BEFORE the membership write, so a
// concurrent verify cannot create two accounts from one proof. A domain
// refusal (closed SACCO, retired identity) is checked before the code is
// consumed where possible — asking for a new code because the SACCO was
// closed would be a poor first impression.
func signupVerify(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Phone string `json:"phone" binding:"required"`
		Code  string `json:"code"  binding:"required,len=6,numeric"`
		Name  string `json:"name"  binding:"required"`
		// The SACCO the person is joining from its public profile.
		SACCOID int64 `json:"sacco_id" binding:"required"`
		// Which privacy/terms text the person accepted. Stored only when
		// supplied; the client shows the text and sends its version.
		ConsentVersion string `json:"consent_version"`
	}
	return func(c *gin.Context) {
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

		const (
			outOK = iota
			outInvalidCode
			outSaccoMissing
			outSaccoClosed
			outRetired
		)
		outcome := outOK
		var access, refresh, scope string
		var saccoID int64
		var role string
		var created bool

		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			// The SACCO gate runs first so a valid code is not burned on a
			// profile that cannot accept it. public_saccos() is the
			// anonymous projection, readable before any tenant exists.
			var public bool
			err := tx.QueryRow(c.Request.Context(),
				`SELECT public_signup FROM public_saccos() WHERE id = $1`, req.SACCOID).
				Scan(&public)
			if errors.Is(err, pgx.ErrNoRows) {
				outcome = outSaccoMissing
				return nil
			}
			if err != nil {
				return err
			}
			if !public {
				outcome = outSaccoClosed
				return nil
			}

			ok, err := consumeOtp(c.Request.Context(), tx, req.Phone, req.Code, "signup")
			if err != nil {
				return err
			}
			if !ok {
				outcome = outInvalidCode
				return nil // commit: the failed attempt must persist
			}

			var signupUserID int64
			err = tx.QueryRow(c.Request.Context(), `
                                SELECT signup_user_id, sacco_id, role, created
                                FROM signup_customer($1::text, $2::text, $3::bigint, $4::text)`,
				req.Phone, name, req.SACCOID, req.ConsentVersion).
				Scan(&signupUserID, &saccoID, &role, &created)
			if err != nil {
				var pgErr *pgconn.PgError
				if errors.As(err, &pgErr) {
					switch pgErr.Code {
					case "P0002": // no_data_found — SACCO vanished
						outcome = outSaccoMissing
						return nil
					case "23514": // check_violation — closed or retired
						if strings.Contains(pgErr.Message, "retired") {
							outcome = outRetired
						} else {
							outcome = outSaccoClosed
						}
						return nil
					}
				}
				return err
			}

			// The door answers the membership role; the session's DEFAULT
			// workspace is still login_identity's decision (a staff member
			// who signs up as a customer keeps their working session).
			var userID int64
			var loginSacco int64
			var loginRole, loginScope string
			err = tx.QueryRow(c.Request.Context(), `
                                SELECT user_id, sacco_id, role, scope
                                FROM login_identity($1::text, NULL::bigint)`, req.Phone).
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
			respondError(c, err, "signup verify")
			return
		}
		switch outcome {
		case outInvalidCode:
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid code"})
		case outSaccoMissing:
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
		case outSaccoClosed:
			c.JSON(http.StatusForbidden, gin.H{"error": "this SACCO is not accepting new customers"})
		case outRetired:
			c.JSON(http.StatusForbidden, gin.H{"error": "this phone number's account is closed"})
		default:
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
}

// respondOnboardingError maps the doors' PostgreSQL domain errors to HTTP.
// The door is the authority; the handler only translates.
func respondOnboardingError(c *gin.Context, err error) {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "P0002":
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
			return
		case "23514":
			c.JSON(http.StatusForbidden, gin.H{"error": pgErr.Message})
			return
		}
	}
	respondError(c, err, "onboarding")
}

// joinSaccoTx is the caller for the automatic 'transaction' belonging: a
// first parcel to a SACCO the customer does not yet belong to creates the
// relationship. It is called from writeSacco, inside no tenant transaction
// (the door is SECURITY DEFINER and proves the SACCO is public).
func joinSaccoTx(ctx context.Context, pool *db.Pool, userID, saccoID int64, source string) (bool, error) {
	var created bool
	err := db.InTx(ctx, pool, func(tx db.Tx) error {
		return tx.QueryRow(ctx,
			`SELECT created FROM join_sacco($1::bigint, $2::bigint, $3::text)`,
			userID, saccoID, source).Scan(&created)
	})
	return created, err
}
