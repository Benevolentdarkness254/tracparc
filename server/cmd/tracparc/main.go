// Command tracparc is the TracPrac API server: a single binary that ingests
// custody events and serves parcel status derived from the append-only log.
package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/complaint"
	"tracparc/server/internal/config"
	"tracparc/server/internal/configsource"
	"tracparc/server/internal/custody"
	"tracparc/server/internal/db"
	"tracparc/server/internal/loyalty"
	"tracparc/server/internal/notify"
	"tracparc/server/internal/track"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

// identity is the acting principal. SACCOID feeds every db.WithTx call, where
// set_config('app.sacco_id') makes RLS scope the queries; Role is enforced by
// the custody pipeline, not by a rule in a handler.
type identity struct {
	UserID  int64
	SACCOID int64
	Role    string
	// Scope says which world the session acts in (D17): role says what, scope says where.
	Scope string
	// OTPVerifiedAt is the JWT `suv` claim; zero means a password login, too old for step-up.
	OTPVerifiedAt time.Time
}

const identityKey = "tracparc.identity"

var (
	errInvalidCode            = errors.New("invalid code")
	errReverificationRequired = errors.New("reverification required")
	errInvalidCredentials     = errors.New("invalid credentials")
	errParcelNotMine          = errors.New("parcel not found")
	errParcelRejected         = errors.New("parcel registration rejected")
)

// apiError carries an HTTP status and message out of a db.WithTx closure;
// plain errors become a masked 500.
type apiError struct {
	status int
	msg    string
}

func (e *apiError) Error() string { return e.msg }

func respondError(c *gin.Context, err error, what string) {
	var apiErr *apiError
	if errors.As(err, &apiErr) {
		c.JSON(apiErr.status, gin.H{"error": apiErr.msg})
		return
	}
	slog.Error(what, "err", err)
	c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
}

func main() {
	// -health makes the binary its own probe: the runtime image is distroless,
	// so there is no shell or curl, and the address is the listener's own.
	health := flag.Bool("health", false, "probe the configured /healthz and exit (0 healthy, 1 not)")
	flag.Parse()
	if *health {
		healthcheck(os.Getenv("TRACPARC_HTTP_ADDR"))
	}

	cfg, err := config.Load()
	if err != nil {
		slog.Error("config", "err", err)
		os.Exit(1)
	}
	if cfg.ExposeOTP {
		slog.Warn("TRACPARC_EXPOSE_OTP is ON — OTP plaintext will be logged. " +
			"This is for manual device testing only and must never be enabled in production.")
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		slog.Error("database", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	// The dispatcher runs on its own maintenance-role connection to see every
	// tenant's pending rows, which the RLS-scoped app role cannot.
	if cfg.NotifyDatabaseURL != "" {
		notifyPool, err := db.Connect(ctx, cfg.NotifyDatabaseURL)
		if err != nil {
			slog.Error("notify database", "err", err)
			os.Exit(1)
		}
		defer notifyPool.Close()
		// Twilio when configured, otherwise log-only.
		sender := notify.Sender(notify.LogSender{})
		if tw := notify.TwilioFromEnv(); tw != nil {
			sender = tw
			slog.Info("notify sender: Twilio", "from", tw.From)
		} else {
			slog.Info("notify sender: log only (set TRACPARC_TWILIO_* to send SMS)")
		}
		go notify.Run(ctx, notifyPool, sender, 5*time.Second)
	}

	r := NewRouter(cfg, pool)

	// Serve in a goroutine so main can block on the signal context; a listen
	// failure cancels the context and tears startup down.
	srv := &http.Server{Addr: cfg.HTTPAddr, Handler: r}
	go func() {
		slog.Info("listening", "addr", cfg.HTTPAddr)
		if err := srv.ListenAndServe(); err != nil &&
			!errors.Is(err, http.ErrServerClosed) {
			slog.Error("listen", "err", err)
			stop()
		}
	}()
	<-ctx.Done()

	// Stop accepting connections and drain for five seconds — the retry
	// patience of mobile clients.
	shutdown, cancel := context.WithTimeout(context.Background(),
		5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdown)
	slog.Info("stopped")
}

// healthcheck probes the configured /healthz and exits 0 when serving, 1 when
// not. A wildcard host is dialled on loopback, where the listener answers.
func healthcheck(addr string) {
	if addr == "" {
		addr = ":8080"
	}
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		fmt.Fprintf(os.Stderr, "health: cannot parse listen address %q: %v\n", addr, err)
		os.Exit(1)
	}
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "127.0.0.1"
	}
	url := "http://" + net.JoinHostPort(host, port) + "/healthz"

	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get(url)
	if err != nil {
		fmt.Fprintf(os.Stderr, "health: %s unreachable: %v\n", url, err)
		os.Exit(1)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintf(os.Stderr, "health: %s returned %s\n", url, resp.Status)
		os.Exit(1)
	}
	os.Exit(0)
}

// NewRouter builds the real router so the integration suite exercises
// production routes. cors lets the dev Expo Go client clear its preflight.
func cors() gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		if origin != "" {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Vary", "Origin")
		}
		c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, OPTIONS")
		c.Header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-User-Id, X-Sacco-Id, X-Role")
		if c.Request.Method == http.MethodOptions {
			c.Status(http.StatusNoContent)
			c.Abort()
			return
		}
		c.Next()
	}
}

func NewRouter(cfg config.Config, pool *db.Pool) *gin.Engine {
	r := gin.New()
	r.Use(gin.Recovery(), cors(), requestLog())

	r.GET("/healthz", func(c *gin.Context) { c.String(http.StatusOK, "ok") })

	// Public: auth and tracking. The code resolves on its own, and the
	// SECURITY DEFINER doors strip sensitive fields inside SQL.
	var otpSender notify.Sender
	if tw := notify.TwilioFromEnv(); tw != nil {
		otpSender = tw
	}
	r.POST("/v1/auth/otp", rateLimit(5, cfg.DisableRateLimit), requestOtp(pool, cfg.DevAuth, cfg.ExposeOTP, otpSender))
	r.POST("/v1/auth/otp/verify", rateLimit(10, cfg.DisableRateLimit), verifyOtp(pool))
	// Public customer onboarding (D18), anonymous by design: the OTP proves
	// phone ownership and the door assigns only the customer role.
	r.GET("/v1/saccos", rateLimit(60, cfg.DisableRateLimit), listPublicSaccos(pool))
	r.GET("/v1/saccos/:slug", rateLimit(60, cfg.DisableRateLimit), getPublicSacco(pool))
	r.POST("/v1/auth/signup/verify", rateLimit(10, cfg.DisableRateLimit), signupVerify(pool))
	// Staff onboarding (D19) is invitation-only: the token names the
	// invitation, the OTP still proves its phone.
	r.POST("/v1/auth/staff/otp", rateLimit(5, cfg.DisableRateLimit), staffInvitationOtp(pool, cfg.DevAuth, cfg.ExposeOTP, otpSender))
	r.POST("/v1/auth/staff/accept", rateLimit(10, cfg.DisableRateLimit), staffInvitationAccept(pool))
	r.POST("/v1/auth/login", rateLimit(10, cfg.DisableRateLimit), loginWithPassword(pool, cfg))
	r.POST("/v1/auth/refresh", rateLimit(30, cfg.DisableRateLimit), refreshSession(pool, cfg))
	r.GET("/v1/track/:code", rateLimit(60, cfg.DisableRateLimit), getPublicParcel(pool))
	r.GET("/v1/track/:code/tracking", rateLimit(60, cfg.DisableRateLimit), getPublicTracking(pool))

	v1 := r.Group("/v1", authenticate(cfg))
	{
		v1.POST("/parcels", postParcel(pool))
		v1.POST("/events", postEvents(pool))
		v1.GET("/parcels/:code", getParcel(pool))
		v1.GET("/parcels/:code/tracking", getTracking(pool))
		v1.GET("/rates", getRates(pool))
		v1.GET("/my/parcels", myParcels(pool))
		v1.GET("/my/parcels/:code", myParcel(pool))
		// Staff-scoped views: the depot counter queue and the crew's load.
		// A crew member never gets the whole SACCO's parcels.
		v1.GET("/depot/parcels", depotParcels(pool))
		v1.GET("/vehicle/parcels", vehicleParcels(pool))
		// Crew roster and vehicle manifest (D12): the assignment scopes crew
		// custody authority, and the manifest is derived from the log.
		v1.GET("/vehicles/:id/manifest", vehicleManifest(pool))
		v1.GET("/crew-assignments", listCrewAssignments(pool))
		v1.POST("/crew-assignments", assignCrew(pool))
		v1.GET("/my/notifications", myNotifications(pool))
		v1.POST("/positions", postPositions(pool))
		v1.POST("/auth/password", setPassword(pool))
		v1.GET("/my/credentials", myCredentials(pool, cfg))

		// Account area and technical issue queue: an issue report is
		// append-only and tenant-scoped, but never a custody record.
		v1.GET("/my/profile", myProfile(pool))
		// Session scopes (D17): what the caller belongs to. The platform
		// SACCO list is the tech admin's picker, scope-gated in the handler.
		v1.GET("/my/memberships", myMemberships(pool))
		v1.POST("/my/join-sacco", joinSacco(pool))
		v1.POST("/auth/switch-workspace", switchWorkspace(pool))
		v1.GET("/admin/saccos", listPlatformSaccos(pool))
		// Staff onboarding (D19): an ops manager authorises its own SACCO's
		// roles, a tech admin any SACCO. Retirement ends the belonging (D2).
		v1.GET("/admin/staff/invitations", listInvitations(pool))
		v1.POST("/admin/staff/invitations", createInvitation(pool))
		v1.POST("/admin/staff/invitations/:id/revoke", revokeInvitation(pool))
		v1.POST("/admin/staff/retire/:userId", retireStaff(pool))
		// People administration (D24): the roster of everyone who belongs to
		// the SACCO, plus the reversible actions on a person.
		v1.GET("/admin/people", listPeople(pool))
		v1.POST("/admin/people/:userId/reinstate", reinstatePerson(pool))
		v1.POST("/admin/people/:userId/block", setPersonBlocked(pool, true))
		v1.POST("/admin/people/:userId/unblock", setPersonBlocked(pool, false))
		// The SACCO's public profile and counter QR link; the slug is stable
		// because it is published.
		v1.GET("/admin/sacco/profile", getSaccoProfile(pool))
		v1.PUT("/admin/sacco/profile", putSaccoProfile(pool))
		v1.GET("/admin/sacco/onboarding-link", getOnboardingLink(pool))
		// SACCO registry (000019): tenant lifecycle management for TracPrac
		// staff. Onboarding creates a SACCO; the registry governs its life
		// on the platform — status, registration, county, audit trail.
		v1.GET("/admin/saccos/registry", listSaccos(pool))
		v1.GET("/admin/saccos/registry/:id", getSacco(pool))
		v1.PUT("/admin/saccos/registry/:id", updateSacco(pool))
		v1.POST("/admin/saccos/registry/:id/retire", retireSacco(pool))
		v1.POST("/admin/saccos/registry/:id/reactivate", reactivateSacco(pool))
		v1.GET("/admin/saccos/registry/:id/users", listSaccoUsers(pool))
		v1.GET("/admin/saccos/registry/:id/audit", listSaccoAudit(pool))
		// Depot handler locations (000020): depot lat/lon for map pins
		// and explicit depot→handler assignments. Controlled by the depot's
		// SACCO ops manager or TracPrac tech_admin.
		v1.GET("/admin/depots/:id/location", getDepotLocation(pool))
		v1.PUT("/admin/depots/:id/location", setDepotLocation(pool))
		v1.GET("/admin/depot-handler-assignments", listDepotHandlerAssignments(pool))
		v1.POST("/admin/depot-handler-assignments", assignDepotHandler(pool))
		v1.POST("/admin/depot-handler-assignments/:id/retire", retireDepotHandlerAssignment(pool))
		v1.POST("/admin/depot-handler-assignments/:id/reinstate", reinstateDepotHandlerAssignment(pool))
		v1.POST("/issue-reports", postIssueReport(pool))
		v1.GET("/admin/issue-reports", listIssueReports(pool))

		// Complaint ticketing (ANCHOR §13 vi) and loss reporting (§13 v):
		// customers raise tickets, ops run the queue, the assignee responds.
		v1.POST("/complaints", postComplaint(pool))
		v1.GET("/my/complaints", myComplaints(pool))
		v1.GET("/my/complaints/:id", myComplaint(pool))
		v1.GET("/complaints", listComplaints(pool))
		// Static sibling of /complaints/:id, which Gin prefers over the
		// parameterised route.
		v1.GET("/complaints/assignees", complaintAssignees(pool))
		v1.GET("/complaints/:id", getComplaint(pool))
		v1.PATCH("/complaints/:id", patchComplaint(pool))
		v1.GET("/parcels/:code/loss-report", lossReport(pool))

		// CRM/loyalty (ANCHOR §13 vii): points accrue on release inside the
		// custody transaction; these routes read the ledger and configure tiers.
		v1.GET("/my/loyalty", myLoyalty(pool))
		v1.GET("/crm/customers/:phone", crmCustomer(pool))
		v1.GET("/crm/tiers", crmTiers(pool))
		v1.PUT("/crm/tiers", putCrmTiers(pool))
		v1.GET("/analytics", analytics(pool))

		// Reference-data sourcing through one validation/dedupe/dry-run
		// pipeline. D21: TracPrac introduces a new SACCO — platform scope only.
		v1.POST("/admin/saccos", onboardSacco(pool))
		v1.POST("/admin/import/:domain", postImport(pool, cfg))
		v1.GET("/admin/import/reports", getImportReports(pool))
		v1.GET("/config/state", getConfigState(pool))
		v1.GET("/config/branding", getBranding(pool))
		v1.PUT("/config/branding", putBranding(pool))
		v1.POST("/config/branding/retire", retireBranding(pool))
		v1.GET("/config/conflicts", getConflicts(pool))
		v1.GET("/config/:domain", getConfigDomain(pool))
		v1.PUT("/config/:domain", putConfigDomain(pool))
		// "D" of manual config CRUD: retire rows so custody history keeps
		// stable ids, never delete them (D2/D8).
		v1.POST("/config/:domain/retire", retireConfigDomain(pool))
		v1.GET("/routes", getRoutes(pool))
		v1.GET("/vehicles", getRegistryDomain(pool, configsource.Vehicles))
		v1.GET("/depots", getRegistryDomain(pool, configsource.Depots))
		v1.GET("/staff", getRegistryDomain(pool, configsource.Crew))
	}
	return r
}

// postEvents ingests a client's queued custody events, one Result per event,
// each echoing the client-generated EventUUID so retries never duplicate.
func postEvents(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Events []custody.Event `json:"events"`
		// A network customer's token names no SACCO; the batch says which.
		SACCOID int64 `json:"sacco_id"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		saccoID, err := writeSacco(c.Request.Context(), pool, id, req.SACCOID)
		if err != nil {
			respondError(c, err, "events sacco")
			return
		}
		results := make([]custody.Result, 0, len(req.Events))
		for _, ev := range req.Events {
			res, err := custody.Ingest(c.Request.Context(), pool,
				saccoID, id.UserID, id.Role, ev)
			if err != nil {
				slog.Error("ingest", "event_uuid", ev.EventUUID, "err", err)
				res = custody.Result{EventUUID: ev.EventUUID, Error: "internal error"}
			}
			results = append(results, res)
		}
		c.JSON(http.StatusOK, gin.H{"results": results})
	}
}

// postPositions ingests GPS pings; (vehicle_id, recorded_at) is unique, so
// retries are safe on device time.
func postPositions(pool *db.Pool) gin.HandlerFunc {
	type ping struct {
		VehicleID  int64   `json:"vehicle_id" binding:"required"`
		Lat        float64 `json:"lat" binding:"required,gte=-90,lte=90"`
		Lon        float64 `json:"lon" binding:"required,gte=-180,lte=180"`
		RecordedAt string  `json:"recorded_at" binding:"required"`
	}
	type request struct {
		Positions []ping `json:"positions" binding:"required,min=1,max=500"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "vehicle_crew" && id.Role != "depot_handler" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only crews and depot staff post positions"})
			return
		}
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		accepted := 0
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			for _, p := range req.Positions {
				tag, err := tx.Exec(c.Request.Context(), `
                                        INSERT INTO vehicle_positions
                                          (sacco_id, vehicle_id, lat, lon, recorded_at)
                                        VALUES ($1, $2, $3, $4, $5::timestamptz)
                                        ON CONFLICT (vehicle_id, recorded_at) DO NOTHING`,
					id.SACCOID, p.VehicleID, p.Lat, p.Lon, p.RecordedAt)
				if err != nil {
					return err
				}
				accepted += int(tag.RowsAffected())
			}
			return nil
		})
		if err != nil {
			slog.Error("positions", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"accepted": accepted})
	}
}

// getParcel serves derived status plus the custody timeline. The read is
// RLS-scoped, so another SACCO's parcel is 404 just like a missing one.
func getParcel(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		code := c.Param("code")

		var parcelID int64
		var status, lastEvent string
		timeline := make([]gin.H, 0, 8)
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			err := tx.QueryRow(c.Request.Context(), `
                                SELECT parcel_id, status, last_event
                                FROM parcel_status WHERE code = $1`, code).
				Scan(&parcelID, &status, &lastEvent)
			if err != nil {
				return err
			}
			rows, err := tx.Query(c.Request.Context(), `
                                SELECT event_type, actor_id, received_at
                                FROM custody_events ce
                                JOIN parcels p ON p.id = ce.parcel_id
                                WHERE p.code = $1
                                ORDER BY ce.received_at, ce.id`, code)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var et string
				var actor int64
				var at time.Time
				if err := rows.Scan(&et, &actor, &at); err != nil {
					return err
				}
				timeline = append(timeline, gin.H{
					"event_type": et, "actor_id": actor, "at": at,
				})
			}
			return rows.Err()
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
			return
		}
		if err != nil {
			slog.Error("parcel", "code", code, "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		// id rides along: the client outbox addresses events by numeric parcel_id.
		c.JSON(http.StatusOK, gin.H{
			"id": parcelID, "code": code, "status": status,
			"last_event": lastEvent, "timeline": timeline,
		})
	}
}

// requestOtp issues one live code per phone. The issue policy (60s, five per
// rolling hour) lives in SQL, and a refusal looks the same as any other.
func requestOtp(pool *db.Pool, devAuth, exposeOTP bool, sender notify.Sender) gin.HandlerFunc {
	type request struct {
		Phone string `json:"phone" binding:"required"`
		// "signup" creates an account; "signin" (default) signs in or steps up.
		Purpose string `json:"purpose"`
	}
	return func(c *gin.Context) {
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		purpose := req.Purpose
		if purpose == "" {
			purpose = "signin"
		}
		if !otpPurposes[purpose] {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown purpose"})
			return
		}
		plain, err := issueOtp(c.Request.Context(), pool, req.Phone, purpose)
		if errors.Is(err, pgx.ErrNoRows) {
			c.Header("Retry-After", "60")
			c.JSON(http.StatusTooManyRequests, gin.H{"error": "too many codes requested — try again shortly"})
			return
		}
		if err != nil {
			slog.Error("otp insert", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		// The code is never returned. It is logged only when devAuth or
		// ExposeOTP is on — never in a production deploy.
		if sender != nil {
			body := fmt.Sprintf("TracPrac: your verification code is %s (expires in 5 minutes)", plain)
			if err := sender.Send(c.Request.Context(), "sms", req.Phone, body); err != nil {
				slog.Error("otp sms", "phone", req.Phone, "err", err)
			}
		}
		if devAuth || exposeOTP {
			slog.Info("otp issued", "phone", req.Phone, "code", plain)
		} else {
			slog.Info("otp issued", "phone", req.Phone)
		}
		c.JSON(http.StatusAccepted, gin.H{"status": "code sent"})
	}
}

// verifyOtp consumes a code and mints a session in one transaction: a
// half-finished login must not exist.
func verifyOtp(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Phone string `json:"phone" binding:"required"`
		Code  string `json:"code"  binding:"required,len=6,numeric"`
		// "stepup" re-verifies for a sensitive action: a short-lived token
		// carrying `suv` and deliberately no refresh token.
		Purpose string `json:"purpose"`
	}
	return func(c *gin.Context) {
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		// A failed attempt must COMMIT its counter, so the mismatch path returns
		// nil and sets `outcome`; an error would roll the counter back.
		const (
			outOK = iota
			outInvalidCode
			outNotProvisioned
		)
		outcome := outOK
		stepUp := req.Purpose == "stepup"
		var access, refresh string
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			var codeHash string
			var attempts int
			var expiresAt time.Time
			var storedPurpose string
			err := tx.QueryRow(c.Request.Context(), `
                                SELECT code_hash, attempts, expires_at, purpose
                                FROM otp_codes WHERE phone = $1`, req.Phone).
				Scan(&codeHash, &attempts, &expiresAt, &storedPurpose)
			if errors.Is(err, pgx.ErrNoRows) {
				outcome = outInvalidCode
				return nil
			}
			if err != nil {
				return err
			}
			// A signup code is not a sign-in code (D18): spending it here would
			// open an existing account with the signup form's proof.
			if attempts >= 5 || time.Now().After(expiresAt) ||
				storedPurpose != "signin" || auth.Hash(req.Code) != codeHash {
				_, _ = tx.Exec(c.Request.Context(),
					`UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1`,
					req.Phone)
				outcome = outInvalidCode
				return nil // the counter must survive the failure
			}

			// Consume the code, guarded by its hash so two concurrent verifies
			// cannot both win.
			tag, err := tx.Exec(c.Request.Context(),
				`DELETE FROM otp_codes WHERE phone = $1 AND code_hash = $2 AND purpose = 'signin'`,
				req.Phone, codeHash)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				outcome = outInvalidCode
				return nil // a concurrent verify beat us to it
			}

			var userID, saccoID int64
			var role, scope string
			err = tx.QueryRow(c.Request.Context(), `
                                SELECT user_id, sacco_id, role, scope
                                FROM login_identity($1::text, NULL::bigint)`, req.Phone).
				Scan(&userID, &saccoID, &role, &scope)
			if errors.Is(err, pgx.ErrNoRows) {
				outcome = outNotProvisioned
				return nil
			}
			if err != nil {
				return err
			}
			// The door answers the person's DEFAULT workspace (D22): a platform
			// session still names one SACCO, a customer session names none.
			scope, saccoID, role, err = effectiveWorkspace(c.Request.Context(), pool, userID, saccoID, scope, role)
			if err != nil {
				return err
			}

			// Pre-tenant write through a SECURITY DEFINER door: refresh_tokens
			// keeps its owner-only policy.
			if _, err := tx.Exec(c.Request.Context(),
				`SELECT auth_touch_otp_verified($1)`, userID); err != nil {
				return err
			}
			if !stepUp {
				plain, hash := auth.NewRefreshToken()
				if _, err := tx.Exec(c.Request.Context(),
					`SELECT auth_store_refresh_token($1, $2, $3)`,
					userID, hash, auth.RefreshTTL.Seconds()); err != nil {
					return err
				}
				refresh = plain
			}
			access, err = auth.IssueAccessSU(userID, saccoID, role, scope, time.Now())
			return err
		})
		if err != nil {
			slog.Error("otp verify", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		switch outcome {
		case outInvalidCode:
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid code"})
		case outNotProvisioned:
			c.JSON(http.StatusUnauthorized, gin.H{"error": "phone not provisioned"})
		default:
			if stepUp {
				c.JSON(http.StatusOK, gin.H{"access_token": access, "step_up": true})
				return
			}
			c.JSON(http.StatusOK, gin.H{
				"access_token":  access,
				"refresh_token": refresh,
			})
		}
	}
}

// refreshSession rotates a session; refresh tokens are single-use, so a
// stolen one is usable once and the theft surfaces on the next refresh.
func refreshSession(pool *db.Pool, cfg config.Config) gin.HandlerFunc {
	type request struct {
		RefreshToken string `json:"refresh_token" binding:"required"`
	}
	return func(c *gin.Context) {
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		var access, refresh string
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			hash := auth.Hash(req.RefreshToken)
			var userID int64
			err := tx.QueryRow(c.Request.Context(), `
                                SELECT auth_consume_refresh_token($1)`, hash).
				Scan(&userID)
			if errors.Is(err, pgx.ErrNoRows) {
				return errInvalidCode // unknown, expired, or already used
			}
			if err != nil {
				return err
			}

			var saccoID int64
			var role, scope string
			err = tx.QueryRow(c.Request.Context(), `
                                SELECT sacco_id, role, scope
                                FROM login_identity(NULL::text, $1::bigint)`, userID).
				Scan(&saccoID, &role, &scope)
			if errors.Is(err, pgx.ErrNoRows) {
				return errInvalidCode // the user no longer exists
			}
			if err != nil {
				return err
			}
			// The chosen workspace (D22) survives refresh, so an admin does not
			// drop back to the first SACCO every fifteen minutes.
			scope, saccoID, role, err = effectiveWorkspace(c.Request.Context(), pool, userID, saccoID, scope, role)
			if err != nil {
				return err
			}

			// D10: password sessions must re-verify by OTP inside the window. On
			// refusal InTx rolls back, so the refresh token is not burned.
			var lastOtp *time.Time
			err = tx.QueryRow(c.Request.Context(), `
                                SELECT last_otp_verified_at
                                FROM auth_credentials_by_user($1)`, userID).Scan(&lastOtp)
			if errors.Is(err, pgx.ErrNoRows) {
				return errReverificationRequired
			}
			if err != nil {
				return err
			}
			if lastOtp == nil || time.Since(*lastOtp) > time.Duration(cfg.ReauthMaxAgeDays)*24*time.Hour {
				return errReverificationRequired
			}

			plain, newHash := auth.NewRefreshToken()
			if _, err := tx.Exec(c.Request.Context(),
				`SELECT auth_store_refresh_token($1, $2, $3)`,
				userID, newHash, auth.RefreshTTL.Seconds()); err != nil {
				return err
			}
			refresh = plain
			access, err = auth.IssueAccess(userID, saccoID, role, scope)
			return err
		})

		switch {
		case errors.Is(err, errInvalidCode):
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid session"})
		case errors.Is(err, errReverificationRequired):
			c.JSON(http.StatusForbidden, gin.H{
				"error": "verification required",
				"code":  "reverification_required",
			})
		case err != nil:
			slog.Error("refresh", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
		default:
			c.JSON(http.StatusOK, gin.H{
				"access_token":  access,
				"refresh_token": refresh,
			})
		}
	}
}

// loginWithPassword is the everyday sign-in (D10), deliberately
// non-enumerable except for the states the client must recover from.
func loginWithPassword(pool *db.Pool, cfg config.Config) gin.HandlerFunc {
	type request struct {
		Phone    string `json:"phone" binding:"required"`
		Password string `json:"password" binding:"required"`
	}
	return func(c *gin.Context) {
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		var userID, saccoID int64
		var role, scope string
		var hash *string
		var failedAttempts int
		var lockedUntil, lastOtp *time.Time
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			var u int64
			var s int64
			var r, sc string
			qerr := tx.QueryRow(c.Request.Context(), `
                                SELECT user_id, sacco_id, role, scope, password_hash,
                                       failed_attempts, locked_until, last_otp_verified_at
                                FROM auth_credentials_by_phone($1)`, req.Phone).
				Scan(&u, &s, &r, &sc, &hash, &failedAttempts, &lockedUntil, &lastOtp)
			if errors.Is(qerr, pgx.ErrNoRows) {
				return errInvalidCredentials
			}
			if qerr != nil {
				return qerr
			}
			userID, saccoID, role, scope = u, s, r, sc
			return nil
		})
		if errors.Is(err, errInvalidCredentials) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid credentials"})
			return
		}
		if err != nil {
			slog.Error("login lookup", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		scope, saccoID, role, err = effectiveWorkspace(c.Request.Context(), pool, userID, saccoID, scope, role)
		if err != nil {
			slog.Error("login workspace", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		if lockedUntil != nil && time.Now().Before(*lockedUntil) {
			c.JSON(http.StatusForbidden, gin.H{
				"error": "account temporarily locked",
				"code":  "account_locked",
			})
			return
		}
		if hash == nil {
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "no password set; sign in with a one-time code to create one",
				"code":  "password_not_set",
			})
			return
		}
		if !auth.VerifyPassword(*hash, req.Password) {
			if _, err := pool.Exec(c.Request.Context(),
				`SELECT auth_login_failure($1)`, userID); err != nil {
				slog.Error("login failure count", "err", err)
			}
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid credentials"})
			return
		}
		// D10: refuse sign-in when the re-verification window lapsed.
		if lastOtp == nil || time.Since(*lastOtp) > time.Duration(cfg.ReauthMaxAgeDays)*24*time.Hour {
			c.JSON(http.StatusForbidden, gin.H{
				"error": "verification required",
				"code":  "reverification_required",
			})
			return
		}
		if _, err := pool.Exec(c.Request.Context(),
			`SELECT auth_login_success($1)`, userID); err != nil {
			slog.Error("login success reset", "err", err)
		}
		var access, refresh string
		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			plain, hash := auth.NewRefreshToken()
			if _, err := tx.Exec(c.Request.Context(),
				`SELECT auth_store_refresh_token($1, $2, $3)`,
				userID, hash, auth.RefreshTTL.Seconds()); err != nil {
				return err
			}
			refresh = plain
			var err error
			access, err = auth.IssueAccess(userID, saccoID, role, scope)
			return err
		})
		if err != nil {
			slog.Error("login issue", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"access_token":  access,
			"refresh_token": refresh,
		})
	}
}

// setPassword needs a fresh `suv` for a first-time set and the current
// password afterwards, so a stolen step-up token cannot hijack the account.
func setPassword(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password" binding:"required"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if err := auth.ValidatePassword(req.NewPassword); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		var currentHash *string
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			var h *string
			qerr := tx.QueryRow(c.Request.Context(), `
                                SELECT password_hash
                                FROM auth_credentials_by_user($1)`, id.UserID).Scan(&h)
			if errors.Is(qerr, pgx.ErrNoRows) {
				currentHash = nil
				return nil
			}
			if qerr != nil {
				return qerr
			}
			currentHash = h
			return nil
		})
		if err != nil {
			slog.Error("password lookup", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		if currentHash == nil {
			if id.OTPVerifiedAt.IsZero() || time.Since(id.OTPVerifiedAt) > 10*time.Minute {
				c.JSON(http.StatusForbidden, gin.H{
					"error": "verification required",
					"code":  "step_up_required",
				})
				return
			}
		} else {
			if req.CurrentPassword == "" {
				// The code lets the client switch the screen into CHANGE mode
				// (ask for the current password) instead of dead-ending on a
				// message it cannot act on.
				c.JSON(http.StatusBadRequest, gin.H{
					"error": "current_password is required",
					"code":  "current_password_required",
				})
				return
			}
			if !auth.VerifyPassword(*currentHash, req.CurrentPassword) {
				c.JSON(http.StatusUnauthorized, gin.H{
					"error": "current password does not match",
					"code":  "wrong_password",
				})
				return
			}
		}
		newHash, err := auth.HashPassword(req.NewPassword)
		if err != nil {
			slog.Error("password hash", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		if _, err := pool.Exec(c.Request.Context(),
			`SELECT auth_set_password($1, $2)`, id.UserID, newHash); err != nil {
			slog.Error("password save", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"password_set": true})
	}
}

// myCredentials reports whether a password is set and re-verification is due.
func myCredentials(pool *db.Pool, cfg config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		var hash *string
		var lastOtp *time.Time
		found := true
		var phone string
		// users is tenant-scoped under RLS, so this read runs inside WithTx.
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			var perr error
			phone, perr = callerPhone(c.Request.Context(), tx, id.UserID)
			if perr != nil {
				return perr
			}
			qerr := tx.QueryRow(c.Request.Context(), `
                                SELECT password_hash, last_otp_verified_at
                                FROM auth_credentials_by_user($1)`, id.UserID).Scan(&hash, &lastOtp)
			if errors.Is(qerr, pgx.ErrNoRows) {
				found = false
				return nil
			}
			return qerr
		})
		if err != nil {
			slog.Error("credentials lookup", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		passwordSet := found && hash != nil
		reauthDue := !found || lastOtp == nil ||
			time.Since(*lastOtp) > time.Duration(cfg.ReauthMaxAgeDays)*24*time.Hour
		c.JSON(http.StatusOK, gin.H{
			"password_set": passwordSet,
			"reauth_due":   reauthDue,
			"phone":        phone,
		})
	}
}

// postParcel writes the parcel row and its first custody event in one
// transaction; a parcel never exists without its custody record.
func postParcel(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		RouteID        int64  `json:"route_id" binding:"required"`
		SenderName     string `json:"sender_name" binding:"required"`
		SenderPhone    string `json:"sender_phone" binding:"required"`
		RecipientName  string `json:"recipient_name" binding:"required"`
		RecipientPhone string `json:"recipient_phone" binding:"required"`
		// A network customer's token names no SACCO; the write names one. Staff
		// may omit it — their session already names exactly one tenant.
		SACCOID int64 `json:"sacco_id"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		// vehicle_crew records custody status but may not register a new parcel.
		if id.Role == "vehicle_crew" {
			c.JSON(http.StatusForbidden, gin.H{"error": "vehicle_crew may not create parcels"})
			return
		}
		saccoID, err := writeSacco(c.Request.Context(), pool, id, req.SACCOID)
		if err != nil {
			respondError(c, err, "parcel sacco")
			return
		}

		code := newParcelCode()
		var parcelID int64
		var rejectReason string
		err = db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			err := tx.QueryRow(c.Request.Context(), `
                                INSERT INTO parcels
                                  (sacco_id, code, route_id, sender_name, sender_phone,
                                   recipient_name, recipient_phone)
                                VALUES ($1, $2, $3, $4, $5, $6, $7)
                                RETURNING id`,
				saccoID, code, req.RouteID,
				req.SenderName, req.SenderPhone,
				req.RecipientName, req.RecipientPhone).Scan(&parcelID)
			if err != nil {
				return err
			}
			// The chain's first link, through the same pipeline. A domain
			// rejection rolls the parcel back: no parcel without a custody record.
			res, err := custody.IngestTx(c.Request.Context(), tx,
				saccoID, id.UserID, id.Role,
				custody.Event{
					EventUUID:  newUUID(),
					ParcelID:   parcelID,
					EventType:  custody.Registered,
					CapturedAt: time.Now().UTC().Format(time.RFC3339),
					Payload:    "{}",
				})
			if err != nil {
				return err
			}
			if res.Error != "" {
				rejectReason = res.Error
				return errParcelRejected
			}
			return nil
		})
		switch {
		case errors.Is(err, errParcelRejected):
			c.JSON(http.StatusBadRequest, gin.H{"error": rejectReason})
		case err != nil:
			respondError(c, err, "parcel create")
		default:
			c.JSON(http.StatusCreated, gin.H{"id": parcelID, "code": code})
		}
	}
}

const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I

func newParcelCode() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	out := make([]byte, 8)
	for i, v := range b {
		out[i] = codeAlphabet[int(v)%len(codeAlphabet)]
	}
	return "TP-" + string(out)
}

func newUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40 // version 4
	b[8] = (b[8] & 0x3f) | 0x80 // variant
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

type trackRow struct {
	origin, destination, ownHandoff, vehHandoff sql.NullString
	stages                                      []byte
	vehicleID                                   sql.NullInt64
	gpsLat, gpsLon                              sql.NullFloat64
	gpsAt                                       sql.NullTime
}

// trackingFromRow merges the milestone and position projections.
func trackingFromRow(code string, r trackRow) gin.H {
	var stages []string
	if len(r.stages) > 0 {
		_ = json.Unmarshal(r.stages, &stages)
	}
	ladder := track.Milestones(r.origin.String, r.destination.String, stages)
	var gps *track.Position
	if r.gpsAt.Valid {
		gps = &track.Position{Lat: r.gpsLat.Float64, Lon: r.gpsLon.Float64,
			RecordedAt: r.gpsAt.Time}
	}
	st := track.Locate(ladder, r.ownHandoff.String, r.vehHandoff.String,
		r.vehicleID.Int64, gps, time.Now())
	return gin.H{"code": code, "tracking": st}
}

// getPublicParcel answers where is it: no identity, and public_track strips
// the sensitive fields.
func getPublicParcel(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		var (
			code, status, lastEvent string
			lastAt                  time.Time
			timeline                []byte
		)
		err := pool.QueryRow(c.Request.Context(),
			`SELECT code, status, last_event, last_event_at, timeline
			 FROM public_track($1)`, c.Param("code")).
			Scan(&code, &status, &lastEvent, &lastAt, &timeline)
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
			return
		}
		if err != nil {
			slog.Error("public track", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"code": code, "status": status,
			"last_event": lastEvent, "last_event_at": lastAt,
			"timeline": json.RawMessage(timeline),
		})
	}
}

// staffRole reports whether the caller is SACCO staff, whose views widen to
// the whole tenant (RLS-scoped).
func staffRole(role string) bool {
	switch role {
	case "depot_handler", "vehicle_crew", "parcel_ops_manager", "tech_admin":
		return true
	}
	return false
}

// wideStaffRole is staff who may see the whole SACCO. A vehicle crew member
// is excluded: their scope is the vehicle they drive (ANCHOR §8).
func wideStaffRole(role string) bool {
	return staffRole(role) && role != "vehicle_crew"
}

// myParcels lists parcels sent to or from the caller. A customer's list spans
// every SACCO they belong to; each read still runs in that tenant.
func myParcels(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		type row struct {
			ID          int64     `json:"id"`
			Code        string    `json:"code"`
			MyRole      string    `json:"my_role"` // "sender" | "recipient" | "staff"
			OtherName   string    `json:"other_name"`
			Origin      string    `json:"origin"`
			Destination string    `json:"destination"`
			Status      string    `json:"status"`
			LastEvent   string    `json:"last_event"`
			SACCOID     int64     `json:"sacco_id"`
			SACCOName   string    `json:"sacco_name"`
			CreatedAt   time.Time `json:"created_at"`
		}
		out := make([]row, 0, 8)
		err := forEachCallerSacco(c.Request.Context(), pool, id, func(tx db.Tx, saccoID int64) error {
			var phone string
			if err := tx.QueryRow(c.Request.Context(),
				`SELECT phone FROM users WHERE id = $1`, id.UserID).Scan(&phone); err != nil {
				return err
			}
			// Staff see the whole SACCO list (their phones are not the parcel
			// phones); a crew member sees only the vehicle load.
			if wideStaffRole(id.Role) {
				phone = ""
			}
			// A customer is often both sides of different parcels, so the list
			// matches either phone; other_name names the counterpart.
			rows, err := tx.Query(c.Request.Context(), `
                                SELECT p.id,
                                       p.code,
                                       CASE WHEN $1 <> '' AND p.sender_phone = $1 THEN 'sender'
                                            WHEN $1 <> '' THEN 'recipient'
                                            ELSE 'staff' END,
                                       CASE WHEN $1 <> '' AND p.sender_phone = $1 THEN p.recipient_name
                                            WHEN $1 <> '' THEN p.sender_name
                                            ELSE '' END,
                                       r.origin,
                                       r.destination,
                                       ps.status,
                                       COALESCE(ps.last_event, ''),
                                       $2::bigint,
                                       (SELECT name FROM saccos WHERE id = $2::bigint),
                                       p.created_at
                                FROM parcels p
                                JOIN parcel_status ps ON ps.parcel_id = p.id
                                JOIN routes r ON r.id = p.route_id
                                WHERE $1 = '' OR p.sender_phone = $1 OR p.recipient_phone = $1
                                ORDER BY p.created_at DESC, p.id DESC`, phone, saccoID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r row
				if err := rows.Scan(&r.ID, &r.Code, &r.MyRole, &r.OtherName,
					&r.Origin, &r.Destination, &r.Status,
					&r.LastEvent, &r.SACCOID, &r.SACCOName, &r.CreatedAt); err != nil {
					return err
				}
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			slog.Error("my parcels", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		sort.SliceStable(out, func(i, j int) bool {
			if out[i].CreatedAt.Equal(out[j].CreatedAt) {
				return out[i].ID > out[j].ID
			}
			return out[i].CreatedAt.After(out[j].CreatedAt)
		})
		c.JSON(http.StatusOK, gin.H{"parcels": out})
	}
}

// myParcel shows a parcel on the public projection. The ownership gate lives
// here, and not-mine is 404 so existence never leaks.
func myParcel(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		code := c.Param("code")

		var (
			status, lastEvent string
			lastAt            time.Time
			timeline          []byte
			found             bool
		)
		err := forEachCallerSacco(c.Request.Context(), pool, id, func(tx db.Tx, saccoID int64) error {
			if found {
				return nil // already answered by an earlier SACCO
			}
			// Staff may open any parcel in the tenant — the widening stays
			// RLS-scoped, and it must run here because public_track() below is
			// SECURITY DEFINER and deliberately bypasses RLS.
			mine := wideStaffRole(id.Role)
			if mine {
				if err := tx.QueryRow(c.Request.Context(),
					`SELECT EXISTS (SELECT 1 FROM parcels p WHERE p.code = $1)`,
					code).Scan(&mine); err != nil {
					return err
				}
			} else {
				var phone string
				if err := tx.QueryRow(c.Request.Context(),
					`SELECT phone FROM users WHERE id = $1`, id.UserID).Scan(&phone); err != nil {
					return err
				}
				if err := tx.QueryRow(c.Request.Context(), `
                                SELECT EXISTS (
                                  SELECT 1 FROM parcels p
                                  WHERE p.code = $1
                                    AND (p.sender_phone = $2 OR p.recipient_phone = $2))`,
					code, phone).Scan(&mine); err != nil {
					return err
				}
			}
			if !mine {
				return nil // not in this SACCO; try the next one
			}
			if err := tx.QueryRow(c.Request.Context(),
				`SELECT status, last_event, last_event_at, timeline
				 FROM public_track($1)`, code).
				Scan(&status, &lastEvent, &lastAt, &timeline); err != nil {
				return err
			}
			found = true
			return nil
		})
		switch {
		case err != nil:
			slog.Error("my parcel", "code", code, "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
		case !found:
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
		default:
			c.JSON(http.StatusOK, gin.H{
				"code": code, "status": status,
				"last_event": lastEvent, "last_event_at": lastAt,
				"timeline": json.RawMessage(timeline),
			})
		}
	}
}

// readTracking reads the staff-side tracking row inside a tenant transaction,
// so a network customer's map uses the same tenant-scoped projection.
func readTracking(ctx context.Context, tx db.Tx, code string) (gin.H, error) {
	var r trackRow
	err := tx.QueryRow(ctx, `
                        SELECT origin, destination, stages, own_handoff,
                               vehicle_id, vehicle_handoff,
                               gps_lat, gps_lon, gps_recorded_at
                        FROM parcel_milestones WHERE code = $1`, code).
		Scan(&r.origin, &r.destination, &r.stages, &r.ownHandoff,
			&r.vehicleID, &r.vehHandoff, &r.gpsLat, &r.gpsLon, &r.gpsAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errParcelNotMine
	}
	if err != nil {
		return nil, err
	}
	return trackingFromRow(code, r), nil
}

func buildTracking(ctx context.Context, pool *db.Pool, saccoID int64, code string) (gin.H, error) {
	var out gin.H
	err := db.WithTx(ctx, pool, saccoID, func(tx db.Tx) error {
		var err error
		out, err = readTracking(ctx, tx, code)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// getTracking is the signed-in map. A customer token names no SACCO, so the
// read runs once per SACCO they belong to until the parcel is found.
func getTracking(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		code := c.Param("code")
		var out gin.H
		err := forEachCallerSacco(c.Request.Context(), pool, id, func(tx db.Tx, _ int64) error {
			if out != nil {
				return nil // already answered by an earlier SACCO
			}
			row, err := readTracking(c.Request.Context(), tx, code)
			if errors.Is(err, errParcelNotMine) {
				return nil // not in this SACCO; try the next one
			}
			if err != nil {
				return err
			}
			out = row
			return nil
		})
		switch {
		case err != nil:
			slog.Error("tracking", "code", code, "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
		case out == nil:
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
		default:
			c.JSON(http.StatusOK, out)
		}
	}
}

// getPublicTracking is the recipient's live map; the public_position door
// makes the read legal.
func getPublicTracking(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		var r trackRow
		err := pool.QueryRow(c.Request.Context(),
			`SELECT origin, destination, stages, own_handoff,
			        vehicle_id, vehicle_handoff,
			        gps_lat, gps_lon, gps_recorded_at
			 FROM public_position($1)`, c.Param("code")).
			Scan(&r.origin, &r.destination, &r.stages, &r.ownHandoff,
				&r.vehicleID, &r.vehHandoff, &r.gpsLat, &r.gpsLon, &r.gpsAt)
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
			return
		}
		if err != nil {
			slog.Error("public tracking", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, trackingFromRow(c.Param("code"), r))
	}
}

// windowHits is the in-memory sliding-minute counter behind rateLimit; a
// multi-instance deployment would move it to Redis.
var windowHits = struct {
	sync.Mutex
	m map[string][]time.Time
}{m: make(map[string][]time.Time)}

func rateLimit(perMinute int, disabled bool) gin.HandlerFunc {
	// Test/CI escape hatch, fixed at construction time so one process can build
	// both a limited and an unlimited router.
	if disabled {
		return func(c *gin.Context) { c.Next() }
	}
	return func(c *gin.Context) {
		// Keyed per route as well as per IP, so a burst on one endpoint cannot
		// exhaust another's budget.
		key := c.ClientIP() + "|" + c.FullPath()
		now := time.Now()
		windowHits.Lock()
		window := windowHits.m[key][:0]
		for _, t := range windowHits.m[key] {
			if now.Sub(t) < time.Minute {
				window = append(window, t)
			}
		}
		if len(window) >= perMinute {
			windowHits.m[key] = window
			windowHits.Unlock()
			c.AbortWithStatusJSON(http.StatusTooManyRequests,
				gin.H{"error": "rate limit exceeded"})
			return
		}
		windowHits.m[key] = append(window, now)
		windowHits.Unlock()
		c.Next()
	}
}

// getRates is the price grid; retired rows are history and never quoted.
func getRates(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		type row struct {
			Destination string  `json:"destination"`
			SizeClass   string  `json:"size_class"`
			Fee         float64 `json:"fee"`
		}
		out := make([]row, 0, 8)
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			rows, err := tx.Query(c.Request.Context(), `
                                SELECT destination, size_class, fee
                                FROM price_rates
                                WHERE retired_at IS NULL
                                ORDER BY 1, 2`)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r row
				if err := rows.Scan(&r.Destination, &r.SizeClass, &r.Fee); err != nil {
					return err
				}
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			slog.Error("rates", "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"rates": out})
	}
}

// authenticate resolves the caller: JWT in production, headers only behind
// DevAuth.
func authenticate(cfg config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		if cfg.DevAuth {
			uid, err1 := strconv.ParseInt(c.GetHeader("X-User-Id"), 10, 64)
			sid, err2 := strconv.ParseInt(c.GetHeader("X-Sacco-Id"), 10, 64)
			if err1 != nil || err2 != nil || uid == 0 || sid == 0 {
				c.AbortWithStatusJSON(http.StatusUnauthorized,
					gin.H{"error": "X-User-Id and X-Sacco-Id required in dev mode"})
				return
			}
			// DevAuth stands in for a fresh OTP so step-up stays usable in dev.
			role := c.GetHeader("X-Role")
			c.Set(identityKey, identity{
				UserID: uid, SACCOID: sid, Role: role,
				Scope:         auth.ScopeForRole(role),
				OTPVerifiedAt: time.Now(),
			})
			c.Next()
			return
		}
		const prefix = "Bearer "
		h := c.GetHeader("Authorization")
		if !strings.HasPrefix(h, prefix) {
			c.AbortWithStatusJSON(http.StatusUnauthorized,
				gin.H{"error": "authentication required"})
			return
		}
		uid, sid, role, scope, suv, err := auth.ParseAccess(strings.TrimPrefix(h, prefix))
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized,
				gin.H{"error": "invalid token"})
			return
		}
		c.Set(identityKey, identity{UserID: uid, SACCOID: sid, Role: role,
			Scope: scope, OTPVerifiedAt: suv})
		c.Next()
	}
}

func identityOf(c *gin.Context) identity {
	id, _ := c.Get(identityKey)
	v, _ := id.(identity)
	return v
}

// requestLog emits one structured line per request after it completes.
func requestLog() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		slog.Info("request",
			"method", c.Request.Method, "path", c.Request.URL.Path,
			"status", c.Writer.Status(), "took", time.Since(start))
	}
}

// myNotifications is the in-app inbox, newest first and cursor-paginated,
// keyed by phone like myParcels.
func myNotifications(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		limit := 50
		if q := c.Query("limit"); q != "" {
			n, err := strconv.Atoi(q)
			if err != nil || n < 1 || n > 100 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "limit must be 1..100"})
				return
			}
			limit = n
		}
		var before int64 // 0 = no cursor
		if q := c.Query("before"); q != "" {
			n, err := strconv.ParseInt(q, 10, 64)
			if err != nil || n < 1 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "before must be a notification id"})
				return
			}
			before = n
		}

		type row struct {
			ID             int64      `json:"id"`
			ParcelCode     string     `json:"parcel_code"`
			Channel        string     `json:"channel"`
			DeliveryStatus string     `json:"delivery_status"` // notifications.status, renamed
			ParcelStatus   string     `json:"parcel_status"`
			LastEvent      string     `json:"last_event"`
			Message        string     `json:"message"`
			CreatedAt      time.Time  `json:"created_at"`
			LastAttemptAt  *time.Time `json:"last_attempt_at"`
		}
		out := make([]row, 0, limit)
		err := forEachCallerSacco(c.Request.Context(), pool, id, func(tx db.Tx, saccoID int64) error {
			phone, err := callerPhone(c.Request.Context(), tx, id.UserID)
			if err != nil {
				return err
			}
			rows, err := tx.Query(c.Request.Context(), `
                                SELECT n.id, p.code, n.channel, n.status,
                                       ps.status, COALESCE(ps.last_event, ''),
                                       n.created_at, n.last_attempt_at
                                FROM notifications n
                                JOIN parcels p        ON p.id = n.parcel_id AND p.sacco_id = n.sacco_id
                                JOIN parcel_status ps ON ps.parcel_id = n.parcel_id
                                WHERE n.recipient = $1 AND ($2::bigint = 0 OR n.id < $2)
                                ORDER BY n.id DESC
                                LIMIT $3`, phone, before, limit)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r row
				if err := rows.Scan(&r.ID, &r.ParcelCode, &r.Channel, &r.DeliveryStatus,
					&r.ParcelStatus, &r.LastEvent, &r.CreatedAt, &r.LastAttemptAt); err != nil {
					return err
				}
				r.Message = fmt.Sprintf("TracPrac: parcel %s is now %s", r.ParcelCode, r.ParcelStatus)
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			respondErr(c, err, "my notifications failed")
			return
		}
		// Newest first across every SACCO; the page limit applies to the merged list.
		sort.SliceStable(out, func(i, j int) bool { return out[i].ID > out[j].ID })
		if len(out) > limit {
			out = out[:limit]
		}
		c.JSON(http.StatusOK, gin.H{"notifications": out})
	}
}

// callerPhone resolves the acting user's phone, the key that ties a user to
// the parcels they sent or received.
func callerPhone(ctx context.Context, tx db.Tx, userID int64) (string, error) {
	var phone string
	err := tx.QueryRow(ctx, `SELECT phone FROM users WHERE id = $1`, userID).Scan(&phone)
	return phone, err
}

func respondErr(c *gin.Context, err error, logMsg string) {
	var ae *apiError
	switch {
	case errors.As(err, &ae):
		c.JSON(ae.status, gin.H{"error": ae.msg})
	case errors.Is(err, errParcelNotMine):
		c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
	default:
		slog.Error(logMsg, "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
	}
}

// complaintRow is the shared ticket projection; staff-only fields stay empty
// on customer views.
type complaintRow struct {
	ID            int64      `json:"id"`
	Ticket        string     `json:"ticket"`
	ParcelCode    string     `json:"parcel_code"`
	IssueType     string     `json:"issue_type"`
	Description   string     `json:"description"`
	Status        string     `json:"status"`
	Response      *string    `json:"response"`
	Resolution    *string    `json:"resolution"`
	RaisedByName  string     `json:"raised_by_name,omitempty"`
	RaisedByPhone string     `json:"raised_by_phone,omitempty"`
	AssignedTo    *int64     `json:"assigned_to,omitempty"`
	AssignedName  *string    `json:"assigned_to_name,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
	ClosedAt      *time.Time `json:"closed_at"`
}

// postComplaint lets a parcel's sender or recipient raise a ticket. Ownership
// is the gate, and the ticket lands in the SACCO that holds the parcel.
func postComplaint(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		ParcelCode  string `json:"parcel_code" binding:"required"`
		IssueType   string `json:"issue_type" binding:"required"`
		Description string `json:"description"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if !complaint.ValidIssue(req.IssueType) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown issue_type"})
			return
		}
		ctx := c.Request.Context()
		var (
			ticketID  int64
			createdAt time.Time
			raised    bool
		)
		err := forEachCallerSacco(ctx, pool, id, func(tx db.Tx, saccoID int64) error {
			if raised {
				return nil
			}
			phone, err := callerPhone(ctx, tx, id.UserID)
			if err != nil {
				return err
			}
			var parcelID int64
			err = tx.QueryRow(ctx, `
				SELECT id FROM parcels
				WHERE code = $1 AND (sender_phone = $2 OR recipient_phone = $2)`,
				req.ParcelCode, phone).Scan(&parcelID)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil // not in this SACCO; try the next one
			}
			if err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `
				INSERT INTO complaints (sacco_id, parcel_id, raised_by, issue_type, description)
				VALUES ($1, $2, $3, $4, $5)
				RETURNING id, created_at`,
				saccoID, parcelID, id.UserID, req.IssueType, req.Description).
				Scan(&ticketID, &createdAt); err != nil {
				return err
			}
			raised = true
			return nil
		})
		if err != nil {
			respondErr(c, err, "raise complaint")
			return
		}
		if !raised {
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
			return
		}
		c.JSON(http.StatusCreated, gin.H{
			"id": ticketID, "ticket": complaint.Ticket(ticketID),
			"parcel_code": req.ParcelCode, "issue_type": req.IssueType,
			"status": "open", "created_at": createdAt,
		})
	}
}

// myComplaints lists the caller's own tickets across every SACCO they belong to.
func myComplaints(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		ctx := c.Request.Context()
		out := make([]complaintRow, 0, 8)
		err := forEachCallerSacco(ctx, pool, id, func(tx db.Tx, saccoID int64) error {
			rows, err := tx.Query(ctx, `
				SELECT c.id, p.code, c.issue_type, c.description, c.status,
				       c.response, c.resolution, COALESCE(au.name, ''),
				       c.created_at, c.updated_at, c.closed_at
				FROM complaints c
				JOIN parcels p ON p.id = c.parcel_id
				LEFT JOIN users au ON au.id = c.assigned_to
				WHERE c.raised_by = $1
				ORDER BY c.created_at DESC, c.id DESC`, id.UserID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r complaintRow
				if err := rows.Scan(&r.ID, &r.ParcelCode, &r.IssueType, &r.Description,
					&r.Status, &r.Response, &r.Resolution, &r.AssignedName,
					&r.CreatedAt, &r.UpdatedAt, &r.ClosedAt); err != nil {
					return err
				}
				r.Ticket = complaint.Ticket(r.ID)
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			respondErr(c, err, "my complaints")
			return
		}
		sort.SliceStable(out, func(i, j int) bool {
			if out[i].CreatedAt.Equal(out[j].CreatedAt) {
				return out[i].ID > out[j].ID
			}
			return out[i].CreatedAt.After(out[j].CreatedAt)
		})
		c.JSON(http.StatusOK, gin.H{"complaints": out})
	}
}

// myComplaint shows one of the caller's tickets; someone else's is 404.
func myComplaint(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		cid, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid complaint id"})
			return
		}
		ctx := c.Request.Context()
		var r complaintRow
		found := false
		err = forEachCallerSacco(ctx, pool, id, func(tx db.Tx, saccoID int64) error {
			if found {
				return nil
			}
			err := tx.QueryRow(ctx, `
				SELECT c.id, p.code, c.issue_type, c.description, c.status,
				       c.response, c.resolution, COALESCE(au.name, ''),
				       c.created_at, c.updated_at, c.closed_at
				FROM complaints c
				JOIN parcels p ON p.id = c.parcel_id
				LEFT JOIN users au ON au.id = c.assigned_to
				WHERE c.id = $1 AND c.raised_by = $2`, cid, id.UserID).
				Scan(&r.ID, &r.ParcelCode, &r.IssueType, &r.Description, &r.Status,
					&r.Response, &r.Resolution, &r.AssignedName,
					&r.CreatedAt, &r.UpdatedAt, &r.ClosedAt)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil // not in this SACCO; try the next one
			}
			if err != nil {
				return err
			}
			found = true
			return nil
		})
		if err != nil {
			respondErr(c, err, "my complaint")
			return
		}
		if !found {
			c.JSON(http.StatusNotFound, gin.H{"error": "complaint not found"})
			return
		}
		r.Ticket = complaint.Ticket(r.ID)
		c.JSON(http.StatusOK, gin.H{"complaint": r})
	}
}

// listComplaints is the ops queue: ops managers see the tenant, depot
// handlers only the tickets assigned to them, with the raiser's contacts.
func listComplaints(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" && id.Role != "depot_handler" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers and depot handlers view the complaint queue"})
			return
		}
		statusFilter := c.Query("status")
		var assigneeFilter *int64
		if id.Role == "depot_handler" {
			assigneeFilter = &id.UserID
		}
		ctx := c.Request.Context()
		out := make([]complaintRow, 0, 16)
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `
				SELECT c.id, p.code, c.issue_type, c.description, c.status,
				       c.response, c.resolution, COALESCE(ru.name, ''), COALESCE(ru.phone, ''),
				       c.assigned_to, COALESCE(au.name, ''),
				       c.created_at, c.updated_at, c.closed_at
				FROM complaints c
				JOIN parcels p ON p.id = c.parcel_id
				LEFT JOIN users ru ON ru.id = c.raised_by
				LEFT JOIN users au ON au.id = c.assigned_to
				WHERE ($1 = '' OR c.status = $1)
				  AND ($2::bigint IS NULL OR c.assigned_to = $2::bigint)
				ORDER BY c.created_at DESC, c.id DESC`, statusFilter, assigneeFilter)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r complaintRow
				if err := rows.Scan(&r.ID, &r.ParcelCode, &r.IssueType, &r.Description,
					&r.Status, &r.Response, &r.Resolution, &r.RaisedByName,
					&r.RaisedByPhone, &r.AssignedTo, &r.AssignedName,
					&r.CreatedAt, &r.UpdatedAt, &r.ClosedAt); err != nil {
					return err
				}
				r.Ticket = complaint.Ticket(r.ID)
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			respondErr(c, err, "complaint queue")
			return
		}
		c.JSON(http.StatusOK, gin.H{"complaints": out})
	}
}

// getComplaint is the staff read of one ticket, with the same visibility
// rule as the queue: not visible is 404, never 403.
func getComplaint(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" && id.Role != "depot_handler" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers and depot handlers view complaint tickets"})
			return
		}
		cid, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid complaint id"})
			return
		}
		var assigneeFilter *int64
		if id.Role == "depot_handler" {
			assigneeFilter = &id.UserID
		}
		ctx := c.Request.Context()
		var r complaintRow
		err = db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			err := tx.QueryRow(ctx, `
				SELECT c.id, p.code, c.issue_type, c.description, c.status,
				       c.response, c.resolution, COALESCE(ru.name, ''), COALESCE(ru.phone, ''),
				       c.assigned_to, COALESCE(au.name, ''),
				       c.created_at, c.updated_at, c.closed_at
				FROM complaints c
				JOIN parcels p ON p.id = c.parcel_id
				LEFT JOIN users ru ON ru.id = c.raised_by
				LEFT JOIN users au ON au.id = c.assigned_to
				WHERE c.id = $1
				  AND ($2::bigint IS NULL OR c.assigned_to = $2::bigint)`,
				cid, assigneeFilter).Scan(&r.ID, &r.ParcelCode, &r.IssueType, &r.Description,
				&r.Status, &r.Response, &r.Resolution, &r.RaisedByName, &r.RaisedByPhone,
				&r.AssignedTo, &r.AssignedName,
				&r.CreatedAt, &r.UpdatedAt, &r.ClosedAt)
			if errors.Is(err, pgx.ErrNoRows) {
				return &apiError{http.StatusNotFound, "complaint not found"}
			}
			return err
		})
		if err != nil {
			respondErr(c, err, "complaint")
			return
		}
		r.Ticket = complaint.Ticket(r.ID)
		c.JSON(http.StatusOK, gin.H{"complaint": r})
	}
}

// complaintAssignees lists the depot handlers a ticket can be delegated to
// (ANCHOR §13 vi); ops only.
func complaintAssignees(pool *db.Pool) gin.HandlerFunc {
	type assignee struct {
		ID   int64  `json:"id"`
		Name string `json:"name"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers assign tickets"})
			return
		}
		ctx := c.Request.Context()
		out := make([]assignee, 0, 8)
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			rows, err := tx.Query(ctx, `
				SELECT u.id, u.name
				FROM sacco_memberships m
				JOIN users u ON u.id = m.user_id
				JOIN roles r ON r.id = m.role_id
				WHERE m.sacco_id = $1
				  AND r.name = 'depot_handler'
				  AND m.retired_at IS NULL
				  AND u.retired_at IS NULL
				ORDER BY u.name`, id.SACCOID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var a assignee
				if err := rows.Scan(&a.ID, &a.Name); err != nil {
					return err
				}
				out = append(out, a)
			}
			return rows.Err()
		})
		if err != nil {
			respondErr(c, err, "complaint assignees")
			return
		}
		c.JSON(http.StatusOK, gin.H{"assignees": out})
	}
}

// patchComplaint assigns, responds or closes a ticket; closing requires a
// recorded resolution.
func patchComplaint(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Action     string `json:"action" binding:"required,oneof=assign respond close"`
		AssignedTo *int64 `json:"assigned_to"`
		Response   string `json:"response"`
		Resolution string `json:"resolution"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" && id.Role != "depot_handler" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers and depot handlers manage complaints"})
			return
		}
		cid, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid complaint id"})
			return
		}
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		ctx := c.Request.Context()
		var newStatus string
		err = db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			var from string
			var assignedTo *int64
			err := tx.QueryRow(ctx,
				`SELECT status, assigned_to FROM complaints WHERE id = $1`, cid).
				Scan(&from, &assignedTo)
			if errors.Is(err, pgx.ErrNoRows) {
				return &apiError{http.StatusNotFound, "complaint not found"}
			}
			if err != nil {
				return err
			}
			to, ok := complaint.Transition(req.Action, from)
			if !ok {
				return &apiError{http.StatusBadRequest,
					fmt.Sprintf("cannot %s a ticket that is %s", req.Action, from)}
			}
			mayWork := id.Role == "parcel_ops_manager" ||
				(id.Role == "depot_handler" && assignedTo != nil && *assignedTo == id.UserID)
			switch req.Action {
			case complaint.ActionAssign:
				if id.Role != "parcel_ops_manager" {
					return &apiError{http.StatusForbidden, "only ops managers assign tickets"}
				}
				if req.AssignedTo == nil {
					return &apiError{http.StatusBadRequest, "assign requires assigned_to"}
				}
				var exists bool
				if err := tx.QueryRow(ctx,
					`SELECT EXISTS (
						SELECT 1 FROM sacco_memberships m
						WHERE m.user_id = $1 AND m.sacco_id = $2 AND m.retired_at IS NULL)`,
					*req.AssignedTo, id.SACCOID).Scan(&exists); err != nil {
					return err
				}
				if !exists {
					return &apiError{http.StatusBadRequest, "assignee not found in this SACCO"}
				}
				_, err = tx.Exec(ctx, `
					UPDATE complaints SET assigned_to = $2, status = 'assigned', updated_at = now()
					WHERE id = $1`, cid, *req.AssignedTo)
			case complaint.ActionRespond:
				if !mayWork {
					return &apiError{http.StatusForbidden, "only the assignee or an ops manager may respond"}
				}
				if strings.TrimSpace(req.Response) == "" {
					return &apiError{http.StatusBadRequest, "respond requires response text"}
				}
				_, err = tx.Exec(ctx, `
					UPDATE complaints SET response = $2, status = 'responded', updated_at = now()
					WHERE id = $1`, cid, req.Response)
			case complaint.ActionClose:
				if !mayWork {
					return &apiError{http.StatusForbidden, "only the assignee or an ops manager may close"}
				}
				if strings.TrimSpace(req.Resolution) == "" {
					return &apiError{http.StatusBadRequest, "close requires a resolution"}
				}
				_, err = tx.Exec(ctx, `
					UPDATE complaints SET resolution = $2, status = 'closed',
					       closed_at = now(), updated_at = now()
					WHERE id = $1`, cid, req.Resolution)
			}
			if err != nil {
				return err
			}
			newStatus = to
			return nil
		})
		if err != nil {
			respondErr(c, err, "patch complaint")
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"id": cid, "ticket": complaint.Ticket(cid), "status": newStatus,
		})
	}
}

// lossReport compiles the parcel's full custody history, with actor identity,
// for the owner or an ops manager (ANCHOR §13 v).
func lossReport(pool *db.Pool) gin.HandlerFunc {
	type evRow struct {
		EventType  string          `json:"event_type"`
		ActorID    int64           `json:"actor_id"`
		ActorName  string          `json:"actor_name"`
		ActorRole  string          `json:"actor_role"`
		CapturedAt time.Time       `json:"captured_at"`
		ReceivedAt time.Time       `json:"received_at"`
		Payload    json.RawMessage `json:"payload"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		// Step-up: compiling actor identity onto the record requires a fresh
		// OTP (within 10 minutes), regardless of session age.
		if id.OTPVerifiedAt.IsZero() || time.Since(id.OTPVerifiedAt) > 10*time.Minute {
			c.JSON(http.StatusForbidden, gin.H{
				"error": "verification required",
				"code":  "step_up_required",
			})
			return
		}
		code := c.Param("code")
		ctx := c.Request.Context()
		var (
			senderName, senderPhone       string
			recipientName, recipientPhone string
			origin, destination           string
			parcelCreated                 time.Time
			sizeClass                     string
			charge                        float64
			paidAt                        *time.Time
			hasBooking                    bool
		)
		timeline := make([]evRow, 0, 8)
		found := false
		err := forEachCallerSacco(ctx, pool, id, func(tx db.Tx, saccoID int64) error {
			if found {
				return nil
			}
			phone, err := callerPhone(ctx, tx, id.UserID)
			if err != nil {
				return err
			}
			var parcelID int64
			err = tx.QueryRow(ctx, `
				SELECT p.id, p.sender_name, p.sender_phone, p.recipient_name,
				       p.recipient_phone, r.origin, r.destination, p.created_at
				FROM parcels p JOIN routes r ON r.id = p.route_id
				WHERE p.code = $1`, code).
				Scan(&parcelID, &senderName, &senderPhone, &recipientName,
					&recipientPhone, &origin, &destination, &parcelCreated)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil // not in this SACCO; try the next one
			}
			if err != nil {
				return err
			}
			if id.Role != "parcel_ops_manager" && senderPhone != phone && recipientPhone != phone {
				return nil // entitled parties only; 404 not 403
			}
			err = tx.QueryRow(ctx,
				`SELECT size_class, charge, payment_confirmed_at FROM bookings WHERE parcel_id = $1`,
				parcelID).Scan(&sizeClass, &charge, &paidAt)
			if err == nil {
				hasBooking = true
			} else if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			// The actor's role comes from the membership at this SACCO (D17);
			// LEFT joins keep an event from dropping out over a missing name.
			rows, err := tx.Query(ctx, `
				SELECT ce.event_type, ce.actor_id, COALESCE(u.name, ''),
				       COALESCE(ro.name,
				           CASE WHEN is_platform_staff(ce.actor_id) THEN 'tech_admin' ELSE '' END),
				       ce.captured_at, ce.received_at, ce.payload
				FROM custody_events ce
				LEFT JOIN users u ON u.id = ce.actor_id
				LEFT JOIN sacco_memberships m
				       ON m.user_id = ce.actor_id AND m.sacco_id = ce.sacco_id
				      AND m.retired_at IS NULL
				LEFT JOIN roles ro ON ro.id = m.role_id
				WHERE ce.parcel_id = $1
				ORDER BY ce.received_at, ce.id`, parcelID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var e evRow
				var payload []byte
				if err := rows.Scan(&e.EventType, &e.ActorID, &e.ActorName, &e.ActorRole,
					&e.CapturedAt, &e.ReceivedAt, &payload); err != nil {
					return err
				}
				e.Payload = json.RawMessage(payload)
				timeline = append(timeline, e)
			}
			if err := rows.Err(); err != nil {
				return err
			}
			found = true
			return nil
		})
		if err != nil {
			respondErr(c, err, "loss report")
			return
		}
		if !found {
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
			return
		}
		resp := gin.H{
			"parcel": gin.H{
				"code": code, "sender_name": senderName, "sender_phone": senderPhone,
				"recipient_name": recipientName, "recipient_phone": recipientPhone,
				"route":      gin.H{"origin": origin, "destination": destination},
				"created_at": parcelCreated,
			},
			"timeline":     timeline,
			"generated_at": time.Now().UTC(),
			"source":       "compiled from the immutable custody log",
		}
		if hasBooking {
			resp["booking"] = gin.H{
				"size_class": sizeClass, "charge": charge, "payment_confirmed_at": paidAt,
			}
		}
		c.JSON(http.StatusOK, resp)
	}
}

func discountFor(tier string, tiers []loyalty.Tier) float64 {
	for _, t := range tiers {
		if t.Tier == tier {
			return t.DiscountPct
		}
	}
	return 0
}

// loyaltyAccountView is one SACCO's rewards for the caller; a customer earns
// points per SACCO.
type loyaltyAccountView struct {
	SACCOID   int64   `json:"sacco_id"`
	SACCOName string  `json:"sacco_name"`
	Points    int     `json:"points"`
	Tier      string  `json:"tier"`
	Discount  float64 `json:"discount_pct"`
	Delivered int     `json:"delivered_parcels_90d"`
	Entries   []gin.H `json:"entries"`
	NextTier  *gin.H  `json:"next_tier,omitempty"`
}

// myLoyalty returns points, tier, discount, progress and the entries ledger.
func myLoyalty(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		ctx := c.Request.Context()
		accounts := make([]loyaltyAccountView, 0, 2)
		err := forEachCallerSacco(ctx, pool, id, func(tx db.Tx, saccoID int64) error {
			phone, err := callerPhone(ctx, tx, id.UserID)
			if err != nil {
				return err
			}
			tiers, err := loyalty.EffectiveTiers(ctx, tx, saccoID)
			if err != nil {
				return err
			}
			delivered, err := loyalty.DeliveredCount(ctx, tx, phone)
			if err != nil {
				return err
			}
			acc := loyaltyAccountView{
				SACCOID:   saccoID,
				Delivered: delivered,
				// A nil slice marshals as JSON null; the client contract is `entries: []`.
				Entries: make([]gin.H, 0, 8),
			}
			if err := tx.QueryRow(ctx,
				`SELECT name FROM saccos WHERE id = $1`, saccoID).Scan(&acc.SACCOName); err != nil {
				return err
			}
			var accountID int64
			err = tx.QueryRow(ctx,
				`SELECT id, points, tier FROM loyalty_accounts
				 WHERE user_id = $1 AND sacco_id = $2`, id.UserID, saccoID).
				Scan(&accountID, &acc.Points, &acc.Tier)
			switch {
			case errors.Is(err, pgx.ErrNoRows):
				// No account yet: show the prospective tier from deliveries.
				acc.Tier, acc.Discount = loyalty.TierFor(delivered, tiers)
				acc.Points = 0
			case err != nil:
				return err
			default:
				acc.Discount = discountFor(acc.Tier, tiers)
				rows, err := tx.Query(ctx, `
					SELECT delta, reason, created_at FROM loyalty_entries
					WHERE account_id = $1
					ORDER BY created_at DESC, id DESC LIMIT 100`, accountID)
				if err != nil {
					return err
				}
				defer rows.Close()
				for rows.Next() {
					var delta int
					var reason string
					var at time.Time
					if err := rows.Scan(&delta, &reason, &at); err != nil {
						return err
					}
					acc.Entries = append(acc.Entries,
						gin.H{"delta": delta, "reason": reason, "created_at": at})
				}
				if err := rows.Err(); err != nil {
					return err
				}
			}
			if name, min, ok := loyalty.NextTier(delivered, tiers); ok {
				acc.NextTier = &gin.H{"tier": name, "min_parcels": min, "parcels_to_go": min - delivered}
			}
			accounts = append(accounts, acc)
			return nil
		})
		if err != nil {
			respondErr(c, err, "my loyalty")
			return
		}
		if len(accounts) == 0 {
			c.JSON(http.StatusOK, gin.H{
				"points": 0, "tier": "standard", "discount_pct": 0,
				"delivered_parcels_90d": 0, "window_days": loyalty.WindowDays,
				"points_per_delivery": loyalty.PointsPerDelivery,
				"entries":             []gin.H{},
				"accounts":            []loyaltyAccountView{},
			})
			return
		}
		// The flat fields come from the account with the most points; `accounts`
		// shows the per-SACCO breakdown.
		primary := accounts[0]
		for _, a := range accounts[1:] {
			if a.Points > primary.Points {
				primary = a
			}
		}
		resp := gin.H{
			"points": primary.Points, "tier": primary.Tier, "discount_pct": primary.Discount,
			"delivered_parcels_90d": primary.Delivered, "window_days": loyalty.WindowDays,
			"points_per_delivery": loyalty.PointsPerDelivery, "entries": primary.Entries,
			"accounts": accounts,
		}
		if primary.NextTier != nil {
			resp["next_tier"] = primary.NextTier
		}
		c.JSON(http.StatusOK, resp)
	}
}

// crmCustomer is the ops customer profile: identity, parcel history and
// loyalty account. Ops managers only.
func crmCustomer(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers view CRM customer profiles"})
			return
		}
		phone := c.Param("phone")
		ctx := c.Request.Context()
		var (
			userID       int64
			name, role   string
			totalParcels int
			delivered    int
			points       int
			tier         string
		)
		recent := make([]gin.H, 0, 10)
		entries := make([]gin.H, 0, 8)
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			// The role shown is the one held at this SACCO (D17).
			err := tx.QueryRow(ctx, `
				SELECT u.id, u.name,
				       COALESCE((SELECT r.name
				                 FROM sacco_memberships m
				                 JOIN roles r ON r.id = m.role_id
				                 WHERE m.user_id = u.id AND m.sacco_id = $2
				                   AND m.retired_at IS NULL), '')
				FROM users u
				WHERE u.phone = $1`, phone, id.SACCOID).
				Scan(&userID, &name, &role)
			if errors.Is(err, pgx.ErrNoRows) {
				return &apiError{http.StatusNotFound, "customer not found"}
			}
			if err != nil {
				return err
			}
			if err := tx.QueryRow(ctx,
				`SELECT count(*) FROM parcels WHERE sender_phone = $1 OR recipient_phone = $1`,
				phone).Scan(&totalParcels); err != nil {
				return err
			}
			delivered, err = loyalty.DeliveredCount(ctx, tx, phone)
			if err != nil {
				return err
			}
			rows, err := tx.Query(ctx, `
				SELECT p.code, ps.status, p.created_at
				FROM parcels p JOIN parcel_status ps ON ps.parcel_id = p.id
				WHERE p.sender_phone = $1 OR p.recipient_phone = $1
				ORDER BY p.created_at DESC, p.id DESC LIMIT 10`, phone)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var code, status string
				var at time.Time
				if err := rows.Scan(&code, &status, &at); err != nil {
					return err
				}
				recent = append(recent, gin.H{"code": code, "status": status, "created_at": at})
			}
			if err := rows.Err(); err != nil {
				return err
			}
			var accountID int64
			err = tx.QueryRow(ctx,
				`SELECT id, points, tier FROM loyalty_accounts WHERE user_id = $1`, userID).
				Scan(&accountID, &points, &tier)
			if errors.Is(err, pgx.ErrNoRows) {
				points, tier = 0, "standard"
				return nil
			}
			if err != nil {
				return err
			}
			erows, err := tx.Query(ctx, `
				SELECT delta, reason, created_at FROM loyalty_entries
				WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`, accountID)
			if err != nil {
				return err
			}
			defer erows.Close()
			for erows.Next() {
				var delta int
				var reason string
				var at time.Time
				if err := erows.Scan(&delta, &reason, &at); err != nil {
					return err
				}
				entries = append(entries, gin.H{"delta": delta, "reason": reason, "created_at": at})
			}
			return erows.Err()
		})
		if err != nil {
			respondErr(c, err, "crm customer")
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"customer": gin.H{"user_id": userID, "name": name, "phone": phone, "role": role},
			"parcels":  gin.H{"total": totalParcels, "delivered_90d": delivered, "recent": recent},
			"loyalty":  gin.H{"points": points, "tier": tier, "entries": entries},
		})
	}
}

// crmTiers returns the effective tier configuration.
func crmTiers(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers view tier configuration"})
			return
		}
		ctx := c.Request.Context()
		var tiers []loyalty.Tier
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			var e error
			tiers, e = loyalty.EffectiveTiers(ctx, tx, id.SACCOID)
			return e
		})
		if err != nil {
			respondErr(c, err, "crm tiers")
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"tiers": tiers, "window_days": loyalty.WindowDays,
			"points_per_delivery": loyalty.PointsPerDelivery,
		})
	}
}

// putCrmTiers replaces the ladder; old rows are retired, never deleted (D2).
func putCrmTiers(pool *db.Pool) gin.HandlerFunc {
	type tierIn struct {
		Tier        string  `json:"tier" binding:"required,oneof=standard silver gold"`
		MinParcels  int     `json:"min_parcels" binding:"gte=0"`
		DiscountPct float64 `json:"discount_pct" binding:"gte=0,lte=100"`
	}
	type request struct {
		Tiers []tierIn `json:"tiers" binding:"required,min=1,max=3"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers configure tiers"})
			return
		}
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		seen := make(map[string]bool, 3)
		for _, t := range req.Tiers {
			if seen[t.Tier] {
				c.JSON(http.StatusBadRequest, gin.H{"error": "duplicate tier " + t.Tier})
				return
			}
			seen[t.Tier] = true
		}
		// PUT replaces the whole ladder, so a partial config would mix old and new
		// rungs or drop the defaults.
		for _, name := range []string{"standard", "silver", "gold"} {
			if !seen[name] {
				c.JSON(http.StatusBadRequest, gin.H{"error": "tiers must include standard, silver and gold"})
				return
			}
		}
		ctx := c.Request.Context()
		var tiers []loyalty.Tier
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			// Retire every active row for the tenant first (never delete — D2),
			// then insert the new ladder.
			if _, err := tx.Exec(ctx, `
				UPDATE loyalty_tiers SET retired_at = now()
				WHERE sacco_id = $1 AND retired_at IS NULL`,
				id.SACCOID); err != nil {
				return err
			}
			for _, t := range req.Tiers {
				if _, err := tx.Exec(ctx, `
					INSERT INTO loyalty_tiers
					  (sacco_id, tier, min_parcels, discount_pct, source, imported_by)
					VALUES ($1, $2, $3, $4, 'manual', $5)`,
					id.SACCOID, t.Tier, t.MinParcels, t.DiscountPct, id.UserID); err != nil {
					return err
				}
			}
			var e error
			tiers, e = loyalty.EffectiveTiers(ctx, tx, id.SACCOID)
			return e
		})
		if err != nil {
			respondErr(c, err, "put crm tiers")
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"tiers": tiers, "window_days": loyalty.WindowDays,
			"points_per_delivery": loyalty.PointsPerDelivery,
		})
	}
}

// analytics is the ops/observer dashboard: headline tiles, complaint
// breakdowns, resolution time, repeat rate and volume by destination. Volume
// groups by route destination because no parcel↔depot link exists yet (§6.11).
func analytics(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Role != "parcel_ops_manager" && id.Role != "observer" {
			c.JSON(http.StatusForbidden, gin.H{"error": "only ops managers and observers view analytics"})
			return
		}
		ctx := c.Request.Context()
		var (
			parcelsTotal, parcels7d     int
			charges7d                   float64
			bookingsTotal, bookingsPaid int
			openComplaints              int
			avgResolutionHours          float64
			repeatRate                  float64
		)
		byStatus := map[string]int{}
		byIssue := map[string]int{}
		tierDist := map[string]int{}
		volumeByDest := make([]gin.H, 0, 8)
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			if err := tx.QueryRow(ctx, `
				SELECT count(*), count(*) FILTER (WHERE created_at >= now() - interval '7 days')
				FROM parcels`).Scan(&parcelsTotal, &parcels7d); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `
				SELECT COALESCE(SUM(b.charge), 0)
				FROM bookings b JOIN parcels p ON p.id = b.parcel_id
				WHERE p.created_at >= now() - interval '7 days'`).Scan(&charges7d); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `
				SELECT count(*), count(*) FILTER (WHERE payment_confirmed_at IS NOT NULL)
				FROM bookings`).Scan(&bookingsTotal, &bookingsPaid); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx,
				`SELECT count(*) FROM complaints WHERE status <> 'closed'`).Scan(&openComplaints); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `
				SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (closed_at - created_at)) / 3600.0), 0)
				FROM complaints WHERE status = 'closed' AND closed_at IS NOT NULL`).
				Scan(&avgResolutionHours); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `
				WITH s AS (
				  SELECT p.sender_phone,
				         count(*) FILTER (WHERE ps.last_event = 'released') AS d
				  FROM parcels p JOIN parcel_status ps ON ps.parcel_id = p.id
				  GROUP BY p.sender_phone)
				SELECT COALESCE((count(*) FILTER (WHERE d >= 2))::float / NULLIF(count(*), 0), 0)
				FROM s`).Scan(&repeatRate); err != nil {
				return err
			}
			groupCount := func(query string, dest map[string]int) error {
				rows, err := tx.Query(ctx, query)
				if err != nil {
					return err
				}
				defer rows.Close()
				for rows.Next() {
					var k string
					var n int
					if err := rows.Scan(&k, &n); err != nil {
						return err
					}
					dest[k] = n
				}
				return rows.Err()
			}
			if err := groupCount(`SELECT status, count(*) FROM complaints GROUP BY status`, byStatus); err != nil {
				return err
			}
			if err := groupCount(`SELECT issue_type, count(*) FROM complaints GROUP BY issue_type`, byIssue); err != nil {
				return err
			}
			if err := groupCount(`SELECT tier, count(*) FROM loyalty_accounts GROUP BY tier`, tierDist); err != nil {
				return err
			}
			rows, err := tx.Query(ctx, `
				SELECT r.destination, count(*)
				FROM parcels p JOIN routes r ON r.id = p.route_id
				GROUP BY r.destination ORDER BY count(*) DESC, r.destination`)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var d string
				var n int
				if err := rows.Scan(&d, &n); err != nil {
					return err
				}
				volumeByDest = append(volumeByDest, gin.H{"destination": d, "parcels": n})
			}
			return rows.Err()
		})
		if err != nil {
			respondErr(c, err, "analytics")
			return
		}
		paymentRate := 0.0
		if bookingsTotal > 0 {
			paymentRate = float64(bookingsPaid) / float64(bookingsTotal)
		}
		c.JSON(http.StatusOK, gin.H{
			"tiles": gin.H{
				"parcels_total": parcelsTotal, "parcels_7d": parcels7d,
				"charges_7d_kes": charges7d, "payment_confirmed_rate": paymentRate,
				"open_complaints": openComplaints,
			},
			"complaints_by_status":  byStatus,
			"complaints_by_issue":   byIssue,
			"avg_resolution_hours":  avgResolutionHours,
			"repeat_customer_rate":  repeatRate,
			"tier_distribution":     tierDist,
			"volume_by_destination": volumeByDest,
		})
	}
}
