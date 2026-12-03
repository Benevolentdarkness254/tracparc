//go:build integration

// Public customer onboarding (D18) and the customer's multi-SACCO belonging
// (D17). These tests exercise the anonymous doors and the real JWT path: a
// customer signs themselves up with no invitation, and a first parcel at a
// new SACCO is the act that joins them to it.
package main

import (
	"context"
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

// newOnboardingRouter is the real router with a signing secret, because the
// public doors mint a session of their own.
func newOnboardingRouter(t *testing.T) http.Handler {
	t.Helper()
	t.Setenv("TRACPARC_JWT_SECRET", "integration-secret")
	return newJwtRouter()
}

var phoneSeq atomic.Int64

// freshPhone returns an unused E.164 Kenyan number. A phone is a global
// identity (D17), so each run needs its own to stay independent of earlier
// runs against the same test database.
func freshPhone() string {
	n := time.Now().UnixNano() + phoneSeq.Add(1)
	return fmt.Sprintf("+2547%08d", n%100000000)
}

// seedCode writes an OTP row directly. The public endpoints are rate limited
// (1/60s, 5/hour per phone), so a test that needs a code seeds it rather than
// calling POST /v1/auth/otp twice.
func seedCode(t *testing.T, phone, code, purpose string) {
	t.Helper()
	ctx := context.Background()
	err := db.InTx(ctx, testPool, func(tx db.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO otp_codes
			(phone, code_hash, expires_at, purpose, issued_at, issued_count, window_start)
			VALUES ($1, $2, now() + interval '5 minutes', $3, now() - interval '2 minutes', 1, now() - interval '2 minutes')
			ON CONFLICT (phone) DO UPDATE SET
				code_hash = EXCLUDED.code_hash,
				attempts = 0,
				expires_at = EXCLUDED.expires_at,
				purpose = EXCLUDED.purpose,
				issued_at = EXCLUDED.issued_at,
				issued_count = 1,
				window_start = EXCLUDED.window_start`,
			phone, auth.Hash(code), purpose)
		return err
	})
	if err != nil {
		t.Fatalf("seed otp: %v", err)
	}
}

// signupCustomer walks the public signup and returns the token response.
func signupCustomer(t *testing.T, h http.Handler, phone, name string, saccoID int64) map[string]any {
	t.Helper()
	seedCode(t, phone, "654321", "signup")
	code, body := doJSON(t, h, http.MethodPost, "/v1/auth/signup/verify", map[string]any{
		"phone":           phone,
		"code":            "654321",
		"name":            name,
		"sacco_id":        saccoID,
		"consent_version": "2026-11",
	}, nil)
	if code != http.StatusCreated {
		t.Fatalf("signup %s = %d %v", phone, code, body)
	}
	access, _ := body["access_token"].(string)
	if access == "" {
		t.Fatalf("signup returned no access token: %v", body)
	}
	return body
}

func bearer(body map[string]any) map[string]string {
	token, _ := body["access_token"].(string)
	return map[string]string{"Authorization": "Bearer " + token}
}

// The public directory is what the onboarding screen shows before anyone is
// signed in: every SACCO that publishes a profile, and one profile by slug.
func TestIntegration_PublicSaccoDirectory(t *testing.T) {
	h := newOnboardingRouter(t)

	code, body := doJSON(t, h, http.MethodGet, "/v1/saccos", nil, nil)
	if code != http.StatusOK {
		t.Fatalf("public saccos = %d %v", code, body)
	}
	saccos, _ := body["saccos"].([]any)
	if len(saccos) < 2 {
		t.Fatalf("directory should list both seeded SACCOs: %v", body)
	}
	first, _ := saccos[0].(map[string]any)
	if got, _ := first["slug"].(string); got == "" {
		t.Fatalf("directory row has no public slug: %v", first)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/saccos/test-umoja-shuttle", nil, nil)
	if code != http.StatusOK {
		t.Fatalf("public sacco = %d %v", code, body)
	}
	if got, _ := body["id"].(float64); int64(got) != 1 {
		t.Fatalf("public sacco id = %v", body["id"])
	}
	if got, _ := body["public_signup"].(bool); !got {
		t.Fatalf("seeded SACCO should accept public signup: %v", body)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/saccos/no-such-sacco", nil, nil)
	if code != http.StatusNotFound {
		t.Fatalf("unknown slug = %d %v, want 404", code, body)
	}
}

// Signup creates the global person and their customer belonging in one
// transaction, then signs them in. Signing up again is idempotent: the same
// phone keeps one identity and one membership at that SACCO.
func TestIntegration_SignupVerify(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()

	body := signupCustomer(t, h, phone, "Self Serve Customer", 1)
	if got, _ := body["created"].(bool); !got {
		t.Fatalf("first signup created = %v, want true", body["created"])
	}
	if got, _ := body["scope"].(string); got != "network" {
		t.Fatalf("signup scope = %v, want network", body["scope"])
	}
	if got, _ := body["role"].(string); got != "customer" {
		t.Fatalf("signup role = %v, want customer", body["role"])
	}
	if got, _ := body["refresh_token"].(string); got == "" {
		t.Fatalf("signup returned no refresh token: %v", body)
	}

	// The token is a real session: it can read the customer's belonging.
	code, memberships := doJSON(t, h, http.MethodGet, "/v1/my/memberships", nil, bearer(body))
	if code != http.StatusOK {
		t.Fatalf("signup memberships = %d %v", code, memberships)
	}
	list, _ := memberships["memberships"].([]any)
	if len(list) != 1 {
		t.Fatalf("new customer should hold one membership: %v", memberships)
	}
	row, _ := list[0].(map[string]any)
	if got, _ := row["role"].(string); got != "customer" {
		t.Fatalf("membership role = %v", row["role"])
	}

	// The identity carries the onboarding provenance.
	ctx := context.Background()
	var channel, name, source string
	err := db.WithTx(ctx, testPool, 1, func(tx db.Tx) error {
		return tx.QueryRow(ctx, `SELECT u.onboarding_channel, u.name, m.source
			FROM users u JOIN sacco_memberships m ON m.user_id = u.id
			WHERE u.phone = $1 AND m.sacco_id = 1`, phone).Scan(&channel, &name, &source)
	})
	if err != nil {
		t.Fatalf("read signed-up identity: %v", err)
	}
	if channel != "self_signup" || source != "self_join" {
		t.Fatalf("signup provenance = channel %q source %q", channel, source)
	}

	// A second signup on the same phone returns the existing identity and
	// does not rewrite the name or add a second membership.
	seedCode(t, phone, "111222", "signup")
	code, again := doJSON(t, h, http.MethodPost, "/v1/auth/signup/verify", map[string]any{
		"phone":    phone,
		"code":     "111222",
		"name":     "Different Name",
		"sacco_id": 1,
	}, nil)
	if code != http.StatusOK {
		t.Fatalf("repeat signup = %d %v", code, again)
	}
	if got, _ := again["created"].(bool); got {
		t.Fatalf("repeat signup created = %v, want false", again["created"])
	}
	var count int
	var storedName string
	err = db.WithTx(ctx, testPool, 1, func(tx db.Tx) error {
		return tx.QueryRow(ctx, `SELECT count(*), min(u.name)
			FROM users u JOIN sacco_memberships m ON m.user_id = u.id
			WHERE u.phone = $1 AND m.sacco_id = 1`, phone).Scan(&count, &storedName)
	})
	if err != nil {
		t.Fatalf("read repeat signup: %v", err)
	}
	if count != 1 || storedName != "Self Serve Customer" {
		t.Fatalf("repeat signup: memberships=%d name=%q", count, storedName)
	}
}

// The authenticated map is a caller-scope read (D17): a customer's token has
// no SACCO claim, so it must be resolved across their memberships, while a
// staff token reads its own tenant. This is the regression test for the
// customer-side 404 that made the logged-in map disappear.
func TestIntegration_AuthenticatedTrackingFollowsScope(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()
	signup := signupCustomer(t, h, phone, "Map Customer", 1)

	register := func(routeID, saccoID int64) string {
		t.Helper()
		code, body := doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
			"route_id":        routeID,
			"sender_name":     "Map Customer",
			"sender_phone":    phone,
			"recipient_name":  "Receiver",
			"recipient_phone": "+254733000333",
			"sacco_id":        saccoID,
		}, bearer(signup))
		if code != http.StatusCreated {
			t.Fatalf("register parcel = %d %v", code, body)
		}
		parcelCode, _ := body["code"].(string)
		if parcelCode == "" {
			t.Fatalf("register returned no code: %v", body)
		}
		return parcelCode
	}

	// The customer's first SACCO and, after a transaction auto-join, their
	// second one both resolve through the network token.
	first := register(1, 1)
	second := register(2, 2)
	for _, parcelCode := range []string{first, second} {
		code, body := doJSON(t, h, http.MethodGet,
			"/v1/parcels/"+parcelCode+"/tracking", nil, bearer(signup))
		if code != http.StatusOK {
			t.Fatalf("customer tracking %s = %d %v", parcelCode, code, body)
		}
		tracking, _ := body["tracking"].(map[string]any)
		if tracking == nil {
			t.Fatalf("customer tracking payload = %v", body)
		}
	}

	// Tenant staff keep their one-SACCO read: the same parcel is visible to
	// the depot handler and the crew member of that SACCO.
	dev := newTestRouter()
	for _, headers := range []map[string]string{opsHeaders(), crewHeaders()} {
		code, body := doJSON(t, dev, http.MethodGet,
			"/v1/parcels/"+first+"/tracking", nil, headers)
		if code != http.StatusOK {
			t.Fatalf("staff tracking = %d %v", code, body)
		}
	}

	// An unknown code is 404, not an empty map.
	code, body := doJSON(t, dev, http.MethodGet,
		"/v1/parcels/TP-NOPE/tracking", nil, opsHeaders())
	if code != http.StatusNotFound {
		t.Fatalf("unknown parcel tracking = %d %v, want 404", code, body)
	}
}

func TestIntegration_MyLoyaltyEmptyLedgerIsArray(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()
	signup := signupCustomer(t, h, phone, "No Points Yet", 1)

	code, body := doJSON(t, h, http.MethodGet, "/v1/my/loyalty", nil, bearer(signup))
	if code != http.StatusOK {
		t.Fatalf("my loyalty = %d %v", code, body)
	}
	entries, ok := body["entries"].([]any)
	if !ok || len(entries) != 0 {
		t.Fatalf("entries = %#v, want an empty JSON array", body["entries"])
	}
	accounts, _ := body["accounts"].([]any)
	if len(accounts) != 1 {
		t.Fatalf("accounts = %#v, want one", body["accounts"])
	}
	account, _ := accounts[0].(map[string]any)
	accountEntries, ok := account["entries"].([]any)
	if !ok || len(accountEntries) != 0 {
		t.Fatalf("account entries = %#v, want an empty JSON array", account["entries"])
	}
}

func TestIntegration_CustomerRoutesFollowSacco(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()
	signup := signupCustomer(t, h, phone, "Route Customer", 1)

	// A network token names no SACCO, so the customer names it for the route
	// picker. Their own SACCO and a public SACCO both resolve.
	for _, saccoID := range []int64{1, 2} {
		code, body := doJSON(t, h, http.MethodGet,
			fmt.Sprintf("/v1/routes?sacco_id=%d", saccoID), nil, bearer(signup))
		if code != http.StatusOK {
			t.Fatalf("customer routes sacco %d = %d %v", saccoID, code, body)
		}
		rows, _ := body["rows"].([]any)
		if len(rows) == 0 {
			t.Fatalf("customer routes sacco %d is empty: %v", saccoID, body)
		}
	}

	// Without a target the network token has no tenant to read.
	code, body := doJSON(t, h, http.MethodGet, "/v1/routes", nil, bearer(signup))
	if code != http.StatusBadRequest {
		t.Fatalf("customer routes without sacco = %d %v, want 400", code, body)
	}
}

// The two OTP purposes do not cross: a sign-in code cannot create an account.
func TestIntegration_SignupRejectsSigninCode(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()
	seedCode(t, phone, "333444", "signin")

	code, body := doJSON(t, h, http.MethodPost, "/v1/auth/signup/verify", map[string]any{
		"phone":    phone,
		"code":     "333444",
		"name":     "Wrong Door",
		"sacco_id": 1,
	}, nil)
	if code != http.StatusUnauthorized {
		t.Fatalf("signin code at signup = %d %v, want 401", code, body)
	}
}

// An unknown SACCO is rejected before the code is spent, so the customer can
// correct the choice and use the same code.
func TestIntegration_SignupUnknownSaccoKeepsCode(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()
	seedCode(t, phone, "555666", "signup")

	code, body := doJSON(t, h, http.MethodPost, "/v1/auth/signup/verify", map[string]any{
		"phone":    phone,
		"code":     "555666",
		"name":     "Patient Customer",
		"sacco_id": 999,
	}, nil)
	if code != http.StatusNotFound {
		t.Fatalf("unknown sacco signup = %d %v, want 404", code, body)
	}

	code, body = doJSON(t, h, http.MethodPost, "/v1/auth/signup/verify", map[string]any{
		"phone":    phone,
		"code":     "555666",
		"name":     "Patient Customer",
		"sacco_id": 1,
	}, nil)
	if code != http.StatusCreated {
		t.Fatalf("same code after unknown sacco = %d %v", code, body)
	}
}

// A signed-in customer joins further SACCOs themselves. The belonging is
// idempotent, and staff sessions cannot use the customer door.
func TestIntegration_JoinSacco(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()
	signup := signupCustomer(t, h, phone, "Network Customer", 1)

	// Already a member at 1: returns the existing role, created=false.
	code, body := doJSON(t, h, http.MethodPost, "/v1/my/join-sacco",
		map[string]any{"sacco_id": 1}, bearer(signup))
	if code != http.StatusOK {
		t.Fatalf("rejoin = %d %v", code, body)
	}
	if got, _ := body["created"].(bool); got {
		t.Fatalf("rejoin created = %v, want false", body["created"])
	}

	// SACCO 2 is a real second relationship (D17): one person, two SACCOs.
	code, body = doJSON(t, h, http.MethodPost, "/v1/my/join-sacco",
		map[string]any{"sacco_id": 2}, bearer(signup))
	if code != http.StatusOK {
		t.Fatalf("join sacco 2 = %d %v", code, body)
	}
	if got, _ := body["created"].(bool); !got {
		t.Fatalf("join sacco 2 created = %v, want true", body["created"])
	}
	if got, _ := body["role"].(string); got != "customer" {
		t.Fatalf("join sacco 2 role = %v", body["role"])
	}

	code, memberships := doJSON(t, h, http.MethodGet, "/v1/my/memberships", nil, bearer(signup))
	if code != http.StatusOK {
		t.Fatalf("memberships = %d %v", code, memberships)
	}
	list, _ := memberships["memberships"].([]any)
	if len(list) != 2 {
		t.Fatalf("customer should belong to two SACCOs: %v", memberships)
	}

	// A staff session is not a customer network session.
	dev := newTestRouter()
	code, body = doJSON(t, dev, http.MethodPost, "/v1/my/join-sacco",
		map[string]any{"sacco_id": 2}, opsHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("staff join-sacco = %d %v, want 403", code, body)
	}

	// The door is on the customer JWT path, so it also validates the target.
	code, body = doJSON(t, h, http.MethodPost, "/v1/my/join-sacco",
		map[string]any{"sacco_id": 999}, bearer(signup))
	if code != http.StatusNotFound {
		t.Fatalf("join unknown sacco = %d %v, want 404", code, body)
	}
}

// Sending a first parcel IS doing business with the SACCO (D18): the customer
// gets a membership with source 'transaction' instead of a hand-written join.
func TestIntegration_FirstParcelJoinsSacco(t *testing.T) {
	h := newOnboardingRouter(t)
	phone := freshPhone()
	signup := signupCustomer(t, h, phone, "Parcel Customer", 1)

	// One membership so far: registration without sacco_id is unambiguous.
	code, body := doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
		"route_id":        2,
		"sender_name":     "Parcel Customer",
		"sender_phone":    phone,
		"recipient_name":  "Mombasa Receiver",
		"recipient_phone": "+254733000111",
		"sacco_id":        2,
	}, bearer(signup))
	if code != http.StatusCreated {
		t.Fatalf("register at sacco 2 = %d %v", code, body)
	}

	ctx := context.Background()
	var source string
	err := db.WithTx(ctx, testPool, 2, func(tx db.Tx) error {
		return tx.QueryRow(ctx, `SELECT m.source
			FROM users u JOIN sacco_memberships m ON m.user_id = u.id
			WHERE u.phone = $1 AND m.sacco_id = 2`, phone).Scan(&source)
	})
	if err != nil {
		t.Fatalf("read auto membership: %v", err)
	}
	if source != "transaction" {
		t.Fatalf("auto-join source = %q, want transaction", source)
	}

	// Now the customer belongs to two SACCOs, so a write must name one.
	code, body = doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
		"route_id":        1,
		"sender_name":     "Parcel Customer",
		"sender_phone":    phone,
		"recipient_name":  "Kisumu Receiver",
		"recipient_phone": "+254733000222",
	}, bearer(signup))
	if code != http.StatusBadRequest {
		t.Fatalf("ambiguous write = %d %v, want 400", code, body)
	}
}
