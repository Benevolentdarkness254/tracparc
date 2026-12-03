// Command tracparc is the TracPrac API server: a single Go binary that
// receives custody events from clients and serves parcel status derived
// from the append-only event log.
//
// Startup order is deliberate — config, then database, then routes — so the
// process fails fast on a misconfigured environment instead of serving
// traffic it cannot handle. Shutdown is graceful: SIGINT/SIGTERM stop
// accepting connections and in-flight requests get a short drain window.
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

// identity is the acting principal for a request. SACCOID is not
// decorative: it is passed into every db.WithTx call, where
// set_config('app.sacco_id', ...) is what makes PostgreSQL RLS scope all
// queries to the caller's SACCO. Role is enforced by the custody pipeline's
// authority matrix (custody.eventRoles) and by postPositions — a rule in a
// handler alone would not be enforcement.
type identity struct {
	UserID  int64
	SACCOID int64
	Role    string
	// Scope says WHICH WORLD the session acts in (D17): "tenant" for SACCO
	// staff locked to one SACCO, "network" for a customer whose records span
	// every SACCO they belong to, "platform" for TracPrac's own staff. The
	// role says what they may DO; the scope says where.
	Scope string
	// OTPVerifiedAt is the JWT's `suv` claim: when the caller last
	// completed an OTP verification. Zero means the session came from a
	// password login (or DevAuth) and is too old for step-up gated actions.
	OTPVerifiedAt time.Time
}

// identityKey is the gin context key under which the authenticate
// middleware stores the identity for later retrieval by handlers.
const identityKey = "tracparc.identity"

var (
	errInvalidCode            = errors.New("invalid code")
	errReverificationRequired = errors.New("reverification required")
	errInvalidCredentials     = errors.New("invalid credentials")
	errParcelNotMine          = errors.New("parcel not found")
	errParcelRejected         = errors.New("parcel registration rejected")
)

// apiError carries an HTTP status + message out of a db.WithTx closure so a
// handler can map a domain rejection (forbidden, bad transition, missing
// field) to the right response without a sentinel per case. SQL failures
// still return plain errors and become a masked 500.
type apiError struct {
	status int
	msg    string
}

func (e *apiError) Error() string { return e.msg }

// respondError maps a handler error onto the wire. A domain rejection
// (apiError) keeps its status and message; anything else is logged and
// masked as a 500 so internals never leak.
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
	// -health turns the binary into its own health probe: it GETs the
	// configured /healthz and exits 0 (healthy) or 1 (not). The container
	// runtime image is distroless — no shell, no curl — so the image's
	// HEALTHCHECK has to be the binary itself. An orchestrator then learns
	// the API is serving before it publishes the service, instead of
	// guessing with a sleep. The address comes from the same
	// TRACPARC_HTTP_ADDR the server listens on, so the probe cannot drift
	// away from the listener.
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

	// The notification dispatcher runs on its OWN connection as the
	// maintenance role: it must see every tenant's pending rows, which the
	// RLS-scoped app role cannot. Cross-tenant work belongs to the
	// maintenance role, never the request path (§6.5). Empty URL disables
	// the worker; custody recording never depends on it.
	if cfg.NotifyDatabaseURL != "" {
		notifyPool, err := db.Connect(ctx, cfg.NotifyDatabaseURL)
		if err != nil {
			slog.Error("notify database", "err", err)
			os.Exit(1)
		}
		defer notifyPool.Close()
		// Twilio when configured (TRACPARC_TWILIO_ACCOUNT_SID/_AUTH_TOKEN/_FROM);
		// otherwise log-only. A trial account only delivers to verified numbers.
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

	// ListenAndServe runs in its own goroutine so main can block on the
	// signal context instead. A listen failure (e.g. port already in use)
	// cancels the context, tearing down startup cleanly.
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

	// Graceful shutdown: stop accepting new connections and give in-flight
	// requests a short drain window. Five seconds matches the patience of
	// mobile clients retrying on reconnect — hanging longer would delay
	// rollout for little benefit.
	shutdown, cancel := context.WithTimeout(context.Background(),
		5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdown)
	slog.Info("stopped")
}

// healthcheck probes the server's own /healthz endpoint and exits with the
// answer: 0 when the API is serving, 1 when it is not. It never touches the
// database — the probe asks "is this process answering requests", which is
// what an orchestrator needs to decide whether to route traffic here.
//
// The listener address is resolved the way the server resolves it: an empty
// value means the default ":8080", and a wildcard host ("", "0.0.0.0",
// "::") is dialled on loopback because that is where the local listener
// actually answers.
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
	// A healthy answer ends the process here: the probe must not fall
	// through into the server's startup path (which would need a database
	// connection the probe deliberately does not make).
	os.Exit(0)
}

// NewRouter builds the complete HTTP router. Extracted from main so the
// integration suite can construct the REAL router in-process against a test
// database with httptest — no divergent "test routes" that drift from
// production. Every route lives here; main only owns process lifecycle
// (config, DB connections, notify worker, signal handling, graceful stop).
// cors lets the Expo Go client call the API from a different origin. In dev the
// app is served by Metro on :8082 and the API is on :8081 — different ports are
// different origins, so fetch sends an OPTIONS preflight before each JSON POST.
// Without this middleware Gin answers OPTIONS with 404, the preflight fails, and
// the client reports a misleading "Network unavailable" instead of the real
// cause. A dev-only convenience: the native app and production web build are
// same-origin, so no credentials are reflected and no cookies are involved.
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

	// Health check is outside every group: orchestrators and load
	// balancers probe it without credentials.
	r.GET("/healthz", func(c *gin.Context) { c.String(http.StatusOK, "ok") })

	// public: auth and the recipient's tracking pages. The code resolves
	// on its own (C5) — no identity, and the SECURITY DEFINER doors strip
	// everything sensitive inside SQL, not in the handler.
	// OTP SMS delivery uses Twilio when TRACPARC_TWILIO_* is set; otherwise nil
	// (log-only in dev/expose mode, never errors out).
	var otpSender notify.Sender
	if tw := notify.TwilioFromEnv(); tw != nil {
		otpSender = tw
	}
	r.POST("/v1/auth/otp", rateLimit(5, cfg.DisableRateLimit), requestOtp(pool, cfg.DevAuth, cfg.ExposeOTP, otpSender))
	r.POST("/v1/auth/otp/verify", rateLimit(10, cfg.DisableRateLimit), verifyOtp(pool))
	// Public customer onboarding (D18): the directory, one SACCO profile,
	// and the signup exchange. All anonymous by design; the OTP is the
	// proof of phone ownership, and the signup door assigns only the
	// customer role.
	r.GET("/v1/saccos", rateLimit(60, cfg.DisableRateLimit), listPublicSaccos(pool))
	r.GET("/v1/saccos/:slug", rateLimit(60, cfg.DisableRateLimit), getPublicSacco(pool))
	r.POST("/v1/auth/signup/verify", rateLimit(10, cfg.DisableRateLimit), signupVerify(pool))
	// Staff onboarding (D19) is invitation-only. The token identifies the
	// invitation; the OTP still proves the invitation's phone. Both are
	// anonymous because the invitee has no session yet.
	r.POST("/v1/auth/staff/otp", rateLimit(5, cfg.DisableRateLimit), staffInvitationOtp(pool, cfg.DevAuth, cfg.ExposeOTP, otpSender))
	r.POST("/v1/auth/staff/accept", rateLimit(10, cfg.DisableRateLimit), staffInvitationAccept(pool))
	r.POST("/v1/auth/login", rateLimit(10, cfg.DisableRateLimit), loginWithPassword(pool, cfg))
	r.POST("/v1/auth/refresh", rateLimit(30, cfg.DisableRateLimit), refreshSession(pool, cfg))
	r.GET("/v1/track/:code", rateLimit(60, cfg.DisableRateLimit), getPublicParcel(pool))
	r.GET("/v1/track/:code/tracking", rateLimit(60, cfg.DisableRateLimit), getPublicTracking(pool))

	// authenticated
	v1 := r.Group("/v1", authenticate(cfg))
	{
		v1.POST("/parcels", postParcel(pool))
		v1.POST("/events", postEvents(pool))
		v1.GET("/parcels/:code", getParcel(pool))
		v1.GET("/parcels/:code/tracking", getTracking(pool))
		v1.GET("/rates", getRates(pool))
		v1.GET("/my/parcels", myParcels(pool))
		v1.GET("/my/parcels/:code", myParcel(pool))
		// Staff-scoped parcel views (ANCHOR §8): the depot counter queue and
		// the crew's on-board load. The customer list stays phone-scoped, and
		// a crew member never gets the whole SACCO's parcels.
		v1.GET("/depot/parcels", depotParcels(pool))
		v1.GET("/vehicle/parcels", vehicleParcels(pool))
		// The crew roster and the vehicle manifest (D12). The roster states
		// who drives which truck — that assignment is what scopes a crew
		// member's custody authority. The manifest is derived from the log:
		// it is what is already on the truck before the depot loads more.
		v1.GET("/vehicles/:id/manifest", vehicleManifest(pool))
		v1.GET("/crew-assignments", listCrewAssignments(pool))
		v1.POST("/crew-assignments", assignCrew(pool))
		v1.GET("/my/notifications", myNotifications(pool))
		v1.POST("/positions", postPositions(pool))
		v1.POST("/auth/password", setPassword(pool))
		v1.GET("/my/credentials", myCredentials(pool, cfg))

		// The account area and the technical issue queue. An issue report is
		// NOT a custody record — it never touches the parcel event log — it is
		// append-only and tenant-scoped on its own. Any signed-in user may
		// raise one; only the technical admins and the ops manager read them.
		v1.GET("/my/profile", myProfile(pool))
		// Session scopes (D17): what the caller belongs to, and moving the
		// session between those workspaces. The platform SACCO list is the
		// tech admin's tenant picker and is scope-gated inside the handler.
		v1.GET("/my/memberships", myMemberships(pool))
		v1.POST("/my/join-sacco", joinSacco(pool))
		v1.POST("/auth/switch-workspace", switchWorkspace(pool))
		v1.GET("/admin/saccos", listPlatformSaccos(pool))
		// Staff onboarding (D19): an ops manager authorises its own SACCO's
		// roles; a tech admin may name any SACCO. Invitations are listed and
		// revoked in the tenant; retirement ends the belonging, never the
		// person (D2, D17).
		v1.GET("/admin/staff/invitations", listInvitations(pool))
		v1.POST("/admin/staff/invitations", createInvitation(pool))
		v1.POST("/admin/staff/invitations/:id/revoke", revokeInvitation(pool))
		v1.POST("/admin/staff/retire/:userId", retireStaff(pool))
		// The SACCO's public profile and the counter QR/link. The profile is
		// tenant-scoped by RLS; the slug is stable because it is published.
		v1.GET("/admin/sacco/profile", getSaccoProfile(pool))
		v1.PUT("/admin/sacco/profile", putSaccoProfile(pool))
		v1.GET("/admin/sacco/onboarding-link", getOnboardingLink(pool))
		v1.POST("/issue-reports", postIssueReport(pool))
		v1.GET("/admin/issue-reports", listIssueReports(pool))

		// Sprint 3 — complaint ticketing (ANCHOR §13 vi) + loss reporting (§13 v).
		// Customers raise and watch their own tickets; ops managers run the
		// queue and assign; the assignee responds/closes. The loss report is
		// an ownership/ops-gated evidence compile of the custody log.
		v1.POST("/complaints", postComplaint(pool))
		v1.GET("/my/complaints", myComplaints(pool))
		v1.GET("/my/complaints/:id", myComplaint(pool))
		v1.GET("/complaints", listComplaints(pool))
		// Static sibling of /complaints/:id — Gin prefers it over the
		// parameterised route, so "assignees" never resolves as a ticket id.
		v1.GET("/complaints/assignees", complaintAssignees(pool))
		v1.GET("/complaints/:id", getComplaint(pool))
		v1.PATCH("/complaints/:id", patchComplaint(pool))
		v1.GET("/parcels/:code/loss-report", lossReport(pool))

		// Sprint 3 — CRM / loyalty (ANCHOR §13 vii). Points accrue on release
		// inside the custody transaction (see loyalty.Accrue); these routes
		// read the ledger and let ops configure tiers + view analytics.
		v1.GET("/my/loyalty", myLoyalty(pool))
		v1.GET("/crm/customers/:phone", crmCustomer(pool))
		v1.GET("/crm/tiers", crmTiers(pool))
		v1.PUT("/crm/tiers", putCrmTiers(pool))
		v1.GET("/analytics", analytics(pool))

		// SACCO reference-data sourcing (ANCHOR §13 ii, D1–D2). Imports run
		// every source through one validation/dedupe/dry-run pipeline; the
		// read endpoints feed client pickers and registry admin screens.
		v1.POST("/admin/import/:domain", postImport(pool, cfg))
		v1.GET("/admin/import/reports", getImportReports(pool))
		v1.GET("/config/state", getConfigState(pool))
		v1.GET("/config/branding", getBranding(pool))
		v1.PUT("/config/branding", putBranding(pool))
		v1.POST("/config/branding/retire", retireBranding(pool))
		v1.GET("/config/conflicts", getConflicts(pool))
		v1.GET("/config/:domain", getConfigDomain(pool))
		v1.PUT("/config/:domain", putConfigDomain(pool))
		// "D" of manual config CRUD: retire (never delete) config rows so
		// custody history keeps pointing at stable ids (D2/D8).
		v1.POST("/config/:domain/retire", retireConfigDomain(pool))
		// Friendly read aliases for client pickers (all authenticated roles).
		v1.GET("/routes", getRegistryDomain(pool, configsource.Routes))
		v1.GET("/vehicles", getRegistryDomain(pool, configsource.Vehicles))
		v1.GET("/depots", getRegistryDomain(pool, configsource.Depots))
		v1.GET("/staff", getRegistryDomain(pool, configsource.Crew))
	}
	return r
}

// postEvents handles POST /v1/events: a client sync flush of one or more
// queued custody events. Design points:
//
//   - A bad event never fails the batch. Each event is ingested
//     independently and gets its own Result, so a client's offline queue
//     can be flushed wholesale and per-event outcomes decided after.
//   - Real ingest failures are logged server-side but reported to the
//     client only as "internal error", so internals never leak over HTTP.
//   - Every Result echoes the client-generated EventUUID, letting the
//     client match outcomes back to its queue entries by that key.
func postEvents(pool *db.Pool) gin.HandlerFunc {
	// The batch shape means the client can replay its whole SQLite outbox
	// in one round trip after reconnecting.
	type request struct {
		Events []custody.Event `json:"events"`
		// A network-scoped customer's token names no SACCO; the outbox
		// flush says which SACCO this batch belongs to. Staff omit it.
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

// postPositions ingests GPS pings from a crew device. Retries are safe:
// (vehicle_id, recorded_at) is unique and duplicates are ignored — the
// same trick as custody idempotency (rule 3), keyed on device time.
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

// getParcel handles GET /v1/parcels/:code: derived status plus the full
// custody timeline, which is exactly what the append-only log guarantees —
// the timeline is the source of truth and the status a view over it.
//
// The whole read runs inside db.WithTx so RLS scopes it to the caller's
// SACCO: a parcel from another SACCO is indistinguishable from one that
// does not exist, and both yield 404.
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
		// ErrNoRows means "not found" — either genuinely absent or hidden
		// by RLS — and both answers are the same 404 by design.
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "parcel not found"})
			return
		}
		if err != nil {
			slog.Error("parcel", "code", code, "err", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		// id rides along because the client outbox addresses custody events by
		// numeric parcel_id — staff need it after a QR scan of the code. The
		// PUBLIC projection (public_track) stays stripped of it.
		c.JSON(http.StatusOK, gin.H{
			"id": parcelID, "code": code, "status": status,
			"last_event": lastEvent, "timeline": timeline,
		})
	}
}

// requestOtp issues a code for a phone. One live code per phone: a new
// request replaces the old one (and resets the attempt counter).
//
// The issue policy (D18) is enforced in the same INSERT: at most one code
// per 60 seconds and five per rolling hour, per phone. Doing it in SQL keeps
// the counters where they are auditable and survives a process restart;
// an app-level counter would reset with the binary. When the policy refuses,
// the statement returns no row — deliberately indistinguishable from any
// other refusal, so the endpoint never confirms whether a phone exists.
func requestOtp(pool *db.Pool, devAuth, exposeOTP bool, sender notify.Sender) gin.HandlerFunc {
	type request struct {
		Phone string `json:"phone" binding:"required"`
		// "signup" issues a code for creating an account; "signin" (the
		// default) covers ordinary sign-in and step-up verification.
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
		// The code is never returned in the response. It is LOGGED when
		// devAuth is on (test checkpoints read it) or when ExposeOTP is on
		// (manual device/Expo-Go testing against a production-auth server —
		// there is no SMS gateway yet, open item: Africa's Talking / Twilio).
		// In a real production deploy neither flag is set and the plaintext
		// never touches the log.
		// Deliver the OTP over SMS when Twilio is configured. Failure is logged
		// without leaking the code so the endpoint stays non-enumerable.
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

// verifyOtp consumes a code and mints a session. The whole exchange —
// check, count the attempt, delete the code, rotate in a refresh token —
// is one transaction: a half-finished login must not exist.
func verifyOtp(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Phone string `json:"phone" binding:"required"`
		Code  string `json:"code"  binding:"required,len=6,numeric"`
		// Purpose "stepup" is a re-verification for a sensitive action, not
		// a sign-in: it issues a short-lived access token carrying `suv`
		// and deliberately NO refresh token, so a step-up can't mint a
		// parallel long-lived session.
		Purpose string `json:"purpose"`
	}
	return func(c *gin.Context) {
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		// A FAILED attempt must commit its counter, so the mismatch path
		// returns nil (commit) and sets `outcome` — returning an error
		// would roll the whole transaction back, wiping the counter and
		// making the 5-attempt cap illusory.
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
				return nil // commit: nothing to count
			}
			if err != nil {
				return err
			}
			// A signup code is not a sign-in code (D18): spending it here
			// would let the signup form's proof open an existing account.
			if attempts >= 5 || time.Now().After(expiresAt) ||
				storedPurpose != "signin" || auth.Hash(req.Code) != codeHash {
				_, _ = tx.Exec(c.Request.Context(),
					`UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1`,
					req.Phone)
				outcome = outInvalidCode
				return nil // commit: the counter must survive the failure
			}

			// Consume the code, guarded by its hash so two concurrent
			// verifies cannot both win.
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
			// The door answers "which workspace is this person's DEFAULT".
			// A platform session still names one SACCO so the tenant-scoped
			// endpoints work; a customer session names none.
			saccoID, err = sessionWorkspace(c.Request.Context(), pool, saccoID, scope)
			if err != nil {
				return err
			}

			// Pre-tenant write, through the SECURITY DEFINER door —
			// refresh_tokens keeps its owner-only policy (see migration
			// 000002). Only the hash is stored, like otp_codes.
			// Stamp the re-verification clock either way — a step-up IS
			// an OTP verification for cadence purposes.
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

// refreshSession rotates a session: a refresh token is SINGLE-USE. A stolen
// refresh token is therefore only usable once, and the theft surfaces as
// the legitimate client's next refresh failing.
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
			saccoID, err = sessionWorkspace(c.Request.Context(), pool, saccoID, scope)
			if err != nil {
				return err
			}

			// D10: password-authenticated sessions may not ride refresh
			// tokens forever. If the caller has not completed an OTP
			// verification inside the configured window, refuse with
			// reverification_required. errReverificationRequired is an
			// error, so InTx rolls the consume back — the refresh token is
			// NOT burned, it just cannot mint new sessions until the caller
			// re-verifies with OTP (which also mints a fresh pair anyway).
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

// loginWithPassword is the everyday sign-in (D10). It is deliberately
// non-enumerable: unknown phone, wrong password and every other failure
// answer with the same 401. The only exceptions are the states the client
// must be told about to recover: password_not_set (sign in with a code
// first), account_locked (back off), reverification_required (OTP due).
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
		saccoID, err = sessionWorkspace(c.Request.Context(), pool, saccoID, scope)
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

// setPassword creates or replaces the caller's password. Two paths:
//   - No password set yet (first-time provisioning): requires a fresh
//     `suv` in the JWT — i.e. the caller just completed an OTP verify.
//   - Password exists: requires the current password.
//
// Changing the password on a fresh OTP (no current password) is NOT
// allowed — a stolen step-up token must not be able to hijack the
// account silently. OTP-only reset flows through the same first-time
// path only when no password exists yet; once set, current password is
// required.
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
				return nil // no credentials row yet -> first-time set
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
			// First-time set: fresh OTP proof in the JWT required.
			if id.OTPVerifiedAt.IsZero() || time.Since(id.OTPVerifiedAt) > 10*time.Minute {
				c.JSON(http.StatusForbidden, gin.H{
					"error": "verification required",
					"code":  "step_up_required",
				})
				return
			}
		} else {
			if req.CurrentPassword == "" {
				c.JSON(http.StatusBadRequest, gin.H{"error": "current_password is required"})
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

// myCredentials tells the client what it needs to route the user into the
// right auth posture: has a password been created, and is the 30-day
// re-verification window lapsed for password-authenticated use?
func myCredentials(pool *db.Pool, cfg config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		var hash *string
		var lastOtp *time.Time
		found := true
		var phone string
		// callerPhone reads users, which is tenant-scoped under RLS — it must
		// run inside WithTx with the caller's SACCO, or the policy raises
		// "tenant context missing" (P0001). The SECURITY DEFINER door works
		// anywhere, but keeping both reads in one tenant transaction is simpler.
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

// postParcel registers a parcel: the row AND the chain's first event are
// written in one transaction through the same ingestion pipeline as every
// later event. If the registered event is rejected (e.g. the caller's role
// may not register), the parcel row is rolled back with it — a parcel can
// never exist without its custody record.
func postParcel(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		RouteID        int64  `json:"route_id" binding:"required"`
		SenderName     string `json:"sender_name" binding:"required"`
		SenderPhone    string `json:"sender_phone" binding:"required"`
		RecipientName  string `json:"recipient_name" binding:"required"`
		RecipientPhone string `json:"recipient_phone" binding:"required"`
		// A customer is network-scoped (D17) and their token names no
		// SACCO, so the write says which one it acts in. Staff may omit it:
		// their session already names exactly one tenant.
		SACCOID int64 `json:"sacco_id"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		// User-approved role rule (20 Nov): vehicle_crew drives a route; they
		// record custody STATUS (in_transit etc. via /v1/events) for parcels
		// already created, but only a depot handler/manager can register a
		// NEW parcel.
		if id.Role == "vehicle_crew" {
			c.JSON(http.StatusForbidden, gin.H{"error": "vehicle_crew may not create parcels"})
			return
		}
		saccoID, err := writeSacco(c.Request.Context(), pool, id, req.SACCOID)
		if err != nil {
			respondError(c, err, "parcel sacco")
			return
		}

		code := newParcelCode() // TP-XXXXXXXX, §6.8 seed walkthrough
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
			// The chain's first link, through the SAME state machine and
			// append-only pipeline as every later event. A domain
			// rejection (res.Error) must roll the parcel back too —
			// returning nil here would commit a parcel with no custody
			// record, which is exactly what rule 1 forbids.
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

// trackRow is one row of parcel_milestones / public_position.
type trackRow struct {
	origin, destination, ownHandoff, vehHandoff sql.NullString
	stages                                      []byte
	vehicleID                                   sql.NullInt64
	gpsLat, gpsLon                              sql.NullFloat64
	gpsAt                                       sql.NullTime
}

// trackingFromRow merges the two paradigms — the only place they meet.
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

// getPublicParcel answers the question a recipient asks: where is it. No
// identity — C5 says the code resolves on its own. Everything sensitive is
// stripped inside public_track, not here.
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

// staffRole reports whether the caller is SACCO staff. Staff register
// parcels for customers whose phones are not theirs, so the phone-scoped
// "my" views must widen to the whole SACCO for staff (they see everything
// the tenant owns, tenant-scoped by RLS).
func staffRole(role string) bool {
	switch role {
	case "depot_handler", "vehicle_crew", "parcel_ops_manager", "tech_admin":
		return true
	}
	return false
}

// wideStaffRole is the staff that may see the whole SACCO's parcel list.
// A vehicle crew member is deliberately NOT widened: their scope is the
// vehicle they drive (GET /v1/vehicle/parcels), and the customer list must
// not become a back door around it (ANCHOR §8).
func wideStaffRole(role string) bool {
	return staffRole(role) && role != "vehicle_crew"
}

// myParcels lists the parcels addressed to or from the caller — the
// user-based view that code lookup (§2.6, §6.4) cannot answer.
//
// A customer is not locked to one SACCO (D17), so the list is gathered from
// every SACCO they belong to; each read still runs in that SACCO's tenant
// transaction, so RLS still bounds it. Staff read their one tenant.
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
			// Staff (depot handlers, ops) register parcels for customers
			// whose phones are not theirs, so a phone-scoped list hides the
			// parcels they just created (bug: "cannot see any parcel I register
			// after refresh"). They see the whole SACCO list instead.
			//
			// A vehicle crew member is NOT widened: they drive a vehicle and
			// work with what is on board (GET /v1/vehicle/parcels), never the
			// whole SACCO's parcels.
			if wideStaffRole(id.Role) {
				phone = ""
			}
			// A customer is often BOTH sides of different parcels: they send
			// one to someone and receive another from someone else. The list
			// therefore matches on EITHER phone, and other_name names the
			// counterpart so the two groups are distinguishable ("sent to
			// them" vs "sent to me"). The phone is not echoed back — the
			// counterpart's number is not the caller's business.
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
		// Several SACCOs contributed rows: newest first across all of them.
		sort.SliceStable(out, func(i, j int) bool {
			if out[i].CreatedAt.Equal(out[j].CreatedAt) {
				return out[i].ID > out[j].ID
			}
			return out[i].CreatedAt.After(out[j].CreatedAt)
		})
		c.JSON(http.StatusOK, gin.H{"parcels": out})
	}
}

// myParcel shows one of the caller's parcels on the PUBLIC projection —
// a sender or recipient sees what the public sees, never actor_id. The
// ownership check sits here, not in public_track: the public door is
// world-readable by code on purpose (C5); this route adds the "is it
// yours" gate. Not-mine answers 404, never 403 — existence must not leak.
//
// A customer's parcels span every SACCO they belong to, so the lookup walks
// those tenants; each step is still an RLS-scoped tenant read.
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
			// Staff may open any parcel in the SACCO: they register parcels
			// for customers, so a phone-scoped "mine" check would hide their
			// own work (same widening as myParcels above). A crew member is
			// excluded for the same reason as in myParcels. The widening is
			// still TENANT-scoped: this EXISTS runs inside WithTx (RLS on
			// parcels), so another SACCO's code yields false → 404. That gate
			// matters because public_track() below is SECURITY DEFINER — it
			// deliberately bypasses RLS for the world-readable public door, so
			// the tenant check must happen here, before we call it.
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

// readTracking reads the staff-side tracking row inside an existing tenant
// transaction. The caller decides which tenant(s) to walk; keeping the query
// here means a network customer's map uses exactly the same tenant-scoped
// projection as a depot handler's, never a cross-tenant shortcut.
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

// buildTracking reads one tenant's tracking row directly. Kept for callers
// that already know the SACCO; the HTTP handler uses the caller-scope walk.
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

// getTracking: the signed-in view. A tenant session reads its own SACCO; a
// network customer has no SACCO claim (D17), so the same read runs once per
// SACCO they belong to until the parcel is found. This is what makes the map
// work for a customer who sent through one SACCO and receives through
// another — a direct id.SACCOID read is 0 for every customer token.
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

// getPublicTracking: the recipient's live map. No identity (C5) — the
// public_position door (migration 000005) is what makes the read legal.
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

// windowHits is the per-IP, per-route sliding-minute counter behind
// rateLimit. In-memory is deliberate for the single-binary pilot: every
// requestOtp costs an SMS, and a fixed window per IP is enough to stop
// abuse. A multi-instance deployment would move this to Redis — open item.
var windowHits = struct {
	sync.Mutex
	m map[string][]time.Time
}{m: make(map[string][]time.Time)}

func rateLimit(perMinute int, disabled bool) gin.HandlerFunc {
	// Test/CI escape hatch: automated suites and load generators legitimately
	// exceed these budgets from one IP. Production leaves it false. Keeping
	// the switch at construction time (not a mutable global) means the
	// dedicated rate-limit scenario can build a limiter-enabled router while
	// the rest of the suite uses a limiter-disabled one in the same process.
	if disabled {
		return func(c *gin.Context) { c.Next() }
	}
	return func(c *gin.Context) {
		// The budget is per ROUTE as well as per IP. The guide's first
		// draft keyed on IP alone, so every rate-limited route shared one
		// window: a handful of /otp/verify or /track calls would exhaust
		// the 5/min OTP budget and lock a legitimate user out of login.
		// c.FullPath() is the stable route pattern, distinct per endpoint.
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

// getRates is the price grid the ops manager quotes from. price_rates is
// a tenant table, so the read runs inside WithTx like every other one;
// retired rows are config history, never quoted (they are retired, not
// deleted — the SACCO-agnostic reference-data rule).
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

// authenticate resolves who is calling. With DevAuth on, identity comes
// from headers so the API can be exercised with curl; in production it is
// a JWT verified against the OTP-issued session — never headers. The
// header path must never activate in production, so it exists solely
// behind the explicit dev flag.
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
			// DevAuth stands in for a fresh OTP sign-in so the step-up
			// gate stays usable in local dev; real JWT sessions carry suv.
			// The scope follows the role, exactly as a real sign-in would
			// derive it from the person's memberships.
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

// identityOf retrieves the identity the authenticate middleware stored.
// The type assertions are unchecked because the middleware always runs
// first on these routes — a zero identity would mean a routing mistake,
// which RLS would then expose as empty results rather than a crash.
func identityOf(c *gin.Context) identity {
	id, _ := c.Get(identityKey)
	v, _ := id.(identity)
	return v
}

// requestLog emits one structured log line per request after it completes,
// giving an audit trail of who hit which endpoint and how long it took —
// useful when diagnosing sync flushes from offline clients.
func requestLog() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		slog.Info("request",
			"method", c.Request.Method, "path", c.Request.URL.Path,
			"status", c.Writer.Status(), "took", time.Since(start))
	}
}

// myNotifications is the in-app inbox (route #26): alerts addressed to the
// caller's phone, newest first, cursor-paginated. Ownership is by phone — the
// same key as myParcels — so customers see their parcels' alerts and staff see
// alerts sent to their own number. The message reflects the parcel's CURRENT
// status (the table stores no body snapshot) and uses the dispatcher's exact
// wording so inbox and SMS stay consistent. No unread state in v1.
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
		// Newest first across every SACCO the caller belongs to, and the
		// page limit still applies to the merged list.
		sort.SliceStable(out, func(i, j int) bool { return out[i].ID > out[j].ID })
		if len(out) > limit {
			out = out[:limit]
		}
		c.JSON(http.StatusOK, gin.H{"notifications": out})
	}
}

// ---------------------------------------------------------------------------
// Sprint 3 — complaint ticketing, loss reporting, CRM/loyalty, analytics.
// Same conventions as the Part 6 handlers: identity from authenticate, every
// read/write inside db.WithTx (RLS scopes the tenant), ownership answered as
// 404-not-403, domain rejections via apiError, SQL failures masked to 500.
// ---------------------------------------------------------------------------

// callerPhone resolves the acting user's phone — the key that ties a user to
// the parcels they sent or received (parcels carry phones, not user ids).
func callerPhone(ctx context.Context, tx db.Tx, userID int64) (string, error) {
	var phone string
	err := tx.QueryRow(ctx, `SELECT phone FROM users WHERE id = $1`, userID).Scan(&phone)
	return phone, err
}

// respondErr maps a handler error to a response: apiError carries its own
// status, errParcelNotMine is the ownership 404, anything else is a masked
// 500 (the detail goes to the log, never to the client).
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

// complaintRow is the shared projection for ticket reads. Customer views
// leave the staff-only fields (raised_by_name, raised_by_phone, assigned_to id)
// empty. The raiser's phone is what lets staff ACTUALLY reach the customer
// behind a ticket — the CRM endpoint searches by phone, so without it a
// delegated complaint is unworkable for the depot handler who must resolve it
// locally (ANCHOR §13 vi).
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

// postComplaint lets a customer raise a ticket against a parcel they own
// (sender or recipient). Ownership is the gate — role is not — because a
// customer is defined by their relationship to the parcel, not their job.
//
// The ticket belongs to the SACCO of the PARCEL, so the write runs in that
// SACCO's tenant transaction — for a customer, that is whichever of their
// SACCOs actually holds the parcel (D17: a customer is not locked to one).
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

// myComplaints lists the caller's own tickets, newest first. A customer's
// tickets span every SACCO they belong to, so the list is gathered from
// each of their tenants.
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

// myComplaint shows one of the caller's tickets (read-only progress). A
// ticket raised by someone else is 404, never 403.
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

// listComplaints is the ops queue. Ops managers see every ticket in the
// tenant; depot handlers see only the tickets assigned to them. ?status=
// filters by workflow state. Staff rows carry the raiser's name and phone:
// the depot handler resolves the ticket locally and must be able to reach the
// customer who raised it.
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

// getComplaint is the staff-side read of one ticket. An ops manager may open
// any ticket in the tenant; a depot handler only a ticket assigned to them —
// the same visibility rule the queue applies, so the detail screen can never
// show a ticket the queue would not list. A ticket the caller may not see is
// 404, not 403: the customer endpoint answers 404 for a ticket that is not
// theirs, and a visible-but-forbidden answer would leak that it exists.
// Staff rows carry the raiser's name and phone so the ticket can be worked
// locally — the depot handler needs to call the customer behind it.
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

// complaintAssignees lists the depot handlers a ticket can be delegated to.
// ANCHOR §13 vi: the parcel ops manager assigns complaints to depot
// managers/handlers, who then resolve them locally — so the picker offers
// handlers, not the whole customer base. Ops only: assigning is an ops act.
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

// patchComplaint advances a ticket: assign (ops only), respond / close (ops
// or the assigned depot handler). The transition rule lives in package
// complaint; closing requires a recorded resolution.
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
			// mayWork: ops may act on anything; a depot handler only on a
			// ticket assigned to them.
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

// lossReport compiles the parcel's FULL custody history into an evidence
// report (ANCHOR §13 v). Unlike the public tracking projection, this is
// authenticated and gated to the parcel's owner or an ops manager, so it
// carries actor identity — it is the record a loss dispute is proved from.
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
		// D10 step-up: this report compiles actor identity onto the custody
		// record — the one action we require a fresh OTP for. Fresh means
		// verified within the last 10 minutes, regardless of session age.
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
			// The actor's role is a property of their BELONGING at this
			// SACCO (D17), not of the person — so the role comes from the
			// membership, and TracPrac's own staff fall back to their
			// platform role. The joins are LEFT: an event must never drop
			// out of the evidence record because a name is missing.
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

// discountFor finds the configured discount for a named tier.
func discountFor(tier string, tiers []loyalty.Tier) float64 {
	for _, t := range tiers {
		if t.Tier == tier {
			return t.DiscountPct
		}
	}
	return 0
}

// loyaltyAccountView is one SACCO's rewards for the caller. A customer is
// not locked to one SACCO (D17), and points are earned PER SACCO, so the
// view is a list; the flat fields at the top level are the primary
// account's (the one with the most points).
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

// myLoyalty is the customer's rewards view: points, tier, discount, the
// delivered-parcel count behind the tier, progress to the next rung, and the
// append-only entries ledger.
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
				// A nil slice marshals as JSON null; the client contract is
				// `entries: []` (an empty ledger is a normal state).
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
		// The primary account is the one with the most points: the flat
		// fields keep the shape the app already renders, while `accounts`
		// shows the breakdown per SACCO.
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

// crmCustomer is the ops customer profile: identity, parcel history, loyalty
// account + ledger. Ops managers only (observers are analytics-only).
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
			// The role shown is the one the person holds AT THIS SACCO
			// (D17): a role is a property of the belonging, not of the
			// person.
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

// crmTiers returns the effective tier configuration (active rows or defaults).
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

// putCrmTiers replaces the active tier configuration. Per D2 the old rows are
// retired, never deleted, so a discount change leaves an auditable trace.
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
		// PUT replaces the whole ladder, so it must be complete. A partial
		// config would leave EffectiveTiers mixing old and new rungs — or, on
		// an empty table, dropping the default rungs entirely.
		for _, name := range []string{"standard", "silver", "gold"} {
			if !seen[name] {
				c.JSON(http.StatusBadRequest, gin.H{"error": "tiers must include standard, silver and gold"})
				return
			}
		}
		ctx := c.Request.Context()
		var tiers []loyalty.Tier
		err := db.WithTx(ctx, pool, id.SACCOID, func(tx db.Tx) error {
			// Retire every active row for the tenant first (never delete —
			// D2), then insert the new ladder. Whole-config replacement keeps
			// the active set exactly the three provided rungs.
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
// breakdowns, resolution time, repeat-customer rate, tier distribution and
// volume by destination. Observers are read-only (ANCHOR §8); every query
// here is a read. Depot-level volume needs a parcel↔depot link that does not
// exist yet (§6.11 open item), so volume is grouped by route destination.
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
