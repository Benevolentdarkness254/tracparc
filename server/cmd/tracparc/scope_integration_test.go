//go:build integration

// Session scope integration tests (D17).
//
// The sign-in token names one workspace. These tests cover the three routes
// that let a client see and move between workspaces, and the authorization
// boundary around them: a customer belongs to every SACCO they deal with but
// to no platform; TracPrac staff see the platform list and nobody else does.
package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"tracparc/server/internal/config"
)

// jwtClaim decodes one claim from an access token. The tests assert what the
// server decided, not the signature — signing is covered by the auth unit
// tests.
func jwtClaim(t *testing.T, token, name string) string {
	t.Helper()
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		t.Fatalf("malformed token %q", token)
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		t.Fatalf("token payload: %v", err)
	}
	var claims map[string]any
	if err := json.Unmarshal(raw, &claims); err != nil {
		t.Fatalf("token claims: %v", err)
	}
	v, _ := claims[name].(string)
	return v
}

// newJwtRouter is the real router with DevAuth OFF, so requests are
// authenticated by the token the login/switch endpoints actually mint.
func newJwtRouter() http.Handler {
	return NewRouter(config.Config{
		DisableRateLimit: true,
		HTTPAddr:         ":0",
		ReauthMaxAgeDays: 30,
	}, testPool)
}

// Every scope sees its own workspace, and the platform flag is true only for
// TracPrac staff.
func TestIntegration_MyMemberships(t *testing.T) {
	h := newTestRouter()
	cases := []struct {
		name            string
		headers         map[string]string
		wantScope       string
		wantRole        string
		wantMemberships int
		wantPlatform    bool
	}{
		{"customer", customerHeaders(), "network", "customer", 1, false},
		{"ops manager", opsHeaders(), "tenant", "parcel_ops_manager", 1, false},
		{"crew", crewHeaders(), "tenant", "vehicle_crew", 1, false},
		{"tech admin", techAdminHeaders(), "platform", "tech_admin", 0, true},
	}
	for _, tc := range cases {
		code, body := doJSON(t, h, http.MethodGet, "/v1/my/memberships", nil, tc.headers)
		if code != http.StatusOK {
			t.Fatalf("%s: memberships = %d %v", tc.name, code, body)
		}
		current, _ := body["current"].(map[string]any)
		if got, _ := current["scope"].(string); got != tc.wantScope {
			t.Fatalf("%s: current scope = %v, want %s", tc.name, current["scope"], tc.wantScope)
		}
		if got, _ := current["role"].(string); got != tc.wantRole {
			t.Fatalf("%s: current role = %v, want %s", tc.name, current["role"], tc.wantRole)
		}
		memberships, _ := body["memberships"].([]any)
		if len(memberships) != tc.wantMemberships {
			t.Fatalf("%s: memberships = %v, want %d rows", tc.name, memberships, tc.wantMemberships)
		}
		if got, _ := body["platform"].(bool); got != tc.wantPlatform {
			t.Fatalf("%s: platform = %v, want %v", tc.name, body["platform"], tc.wantPlatform)
		}
	}
}

// The switcher mints an access token only for a workspace the caller
// demonstrably belongs to.
func TestIntegration_SwitchWorkspace(t *testing.T) {
	t.Setenv("TRACPARC_JWT_SECRET", "integration-secret")
	h := newTestRouter()

	code, body := doJSON(t, h, http.MethodPost, "/v1/auth/switch-workspace",
		map[string]any{"workspace": "1"}, customerHeaders())
	if code != http.StatusOK {
		t.Fatalf("customer switch = %d %v", code, body)
	}
	if got, _ := body["scope"].(string); got != "network" {
		t.Fatalf("customer switch scope = %v", body["scope"])
	}
	if got, _ := body["sacco_id"].(float64); int64(got) != 0 {
		t.Fatalf("customer switch sacco = %v, want 0 (network)", body["sacco_id"])
	}
	token, _ := body["access_token"].(string)
	if jwtClaim(t, token, "scope") != "network" || jwtClaim(t, token, "role") != "customer" {
		t.Fatalf("customer switched token claims wrong: %v", body)
	}

	// A SACCO the caller does not belong to is a 403, not a silent default
	// or a 404 that pretends the tenant does not exist.
	code, body = doJSON(t, h, http.MethodPost, "/v1/auth/switch-workspace",
		map[string]any{"workspace": "2"}, opsHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("ops switch to foreign SACCO = %d %v, want 403", code, body)
	}

	// Only TracPrac staff use the platform workspace.
	code, body = doJSON(t, h, http.MethodPost, "/v1/auth/switch-workspace",
		map[string]any{"workspace": "platform"}, customerHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("customer switch to platform = %d %v, want 403", code, body)
	}
	code, body = doJSON(t, h, http.MethodPost, "/v1/auth/switch-workspace",
		map[string]any{"workspace": "platform"}, techAdminHeaders())
	if code != http.StatusOK {
		t.Fatalf("tech admin switch to platform = %d %v", code, body)
	}
	if got, _ := body["role"].(string); got != "tech_admin" {
		t.Fatalf("platform switch role = %v", body["role"])
	}
	token, _ = body["access_token"].(string)
	if jwtClaim(t, token, "scope") != "platform" {
		t.Fatalf("platform token scope = %q", jwtClaim(t, token, "scope"))
	}

	// TracPrac staff are free to work in ANY SACCO: they hold no membership
	// anywhere, so the switcher must not require one. The scope stays
	// platform and only the working tenant moves, which keeps the cross-SACCO
	// list reachable.
	code, body = doJSON(t, h, http.MethodPost, "/v1/auth/switch-workspace",
		map[string]any{"workspace": "1"}, techAdminHeaders())
	if code != http.StatusOK {
		t.Fatalf("tech admin switch to SACCO = %d %v", code, body)
	}
	if got, _ := body["scope"].(string); got != "platform" {
		t.Fatalf("tech admin SACCO switch scope = %v, want platform", body["scope"])
	}
	if got, _ := body["sacco_id"].(float64); int64(got) != 1 {
		t.Fatalf("tech admin SACCO switch sacco = %v, want 1", body["sacco_id"])
	}
	// A SACCO that does not exist is a 404 — a typo must not mint a token
	// naming a tenant that is not there.
	code, body = doJSON(t, h, http.MethodPost, "/v1/auth/switch-workspace",
		map[string]any{"workspace": "99"}, techAdminHeaders())
	if code != http.StatusNotFound {
		t.Fatalf("tech admin switch to unknown SACCO = %d %v, want 404", code, body)
	}
}

// The platform SACCO list is the tech admin's tenant picker and is closed to
// every SACCO role.
func TestIntegration_PlatformSaccoList(t *testing.T) {
	h := newTestRouter()
	for _, headers := range []map[string]string{opsHeaders(), crewHeaders(), customerHeaders()} {
		code, body := doJSON(t, h, http.MethodGet, "/v1/admin/saccos", nil, headers)
		if code != http.StatusForbidden {
			t.Fatalf("admin/saccos = %d %v, want 403", code, body)
		}
	}
	code, body := doJSON(t, h, http.MethodGet, "/v1/admin/saccos", nil, techAdminHeaders())
	if code != http.StatusOK {
		t.Fatalf("tech admin admin/saccos = %d %v", code, body)
	}
	saccos, _ := body["saccos"].([]any)
	if len(saccos) < 2 {
		t.Fatalf("platform list should carry both seeded SACCOs: %v", body)
	}
	names := map[string]bool{}
	for _, raw := range saccos {
		row, _ := raw.(map[string]any)
		name, _ := row["name"].(string)
		names[name] = true
	}
	for _, want := range []string{"Test Umoja Shuttle", "Test Rift Valley Express"} {
		if !names[want] {
			t.Fatalf("platform list missing %q: %v", want, body)
		}
	}
}

// End to end on the real JWT path: sign in, see the default scope, switch,
// and use the new token. This is what the app does after a workspace pick.
func TestIntegration_WorkspaceSwitchTokenRoundTrip(t *testing.T) {
	t.Setenv("TRACPARC_JWT_SECRET", "integration-secret")
	h := newJwtRouter()

	login := func(phone string) string {
		t.Helper()
		code, body := doJSON(t, h, http.MethodPost, "/v1/auth/login",
			map[string]any{"phone": phone, "password": demoPassword}, nil)
		if code != http.StatusOK {
			t.Fatalf("login %s = %d %v", phone, code, body)
		}
		token, _ := body["access_token"].(string)
		return token
	}

	customer := login("+254700000004")
	if got := jwtClaim(t, customer, "scope"); got != "network" {
		t.Fatalf("customer sign-in scope = %q, want network", got)
	}
	if got := jwtClaim(t, customer, "sacco"); got != "0" {
		t.Fatalf("customer sign-in sacco = %q, want 0", got)
	}
	code, body := doJSON(t, h, http.MethodGet, "/v1/my/profile", nil,
		map[string]string{"Authorization": "Bearer " + customer})
	if code != http.StatusOK {
		t.Fatalf("customer profile = %d %v", code, body)
	}
	if got, _ := body["scope"].(string); got != "network" {
		t.Fatalf("customer profile scope = %v", body["scope"])
	}

	// A customer token cannot reach the platform list even though it is a
	// valid session.
	code, _ = doJSON(t, h, http.MethodGet, "/v1/admin/saccos", nil,
		map[string]string{"Authorization": "Bearer " + customer})
	if code != http.StatusForbidden {
		t.Fatalf("customer admin/saccos = %d, want 403", code)
	}

	tech := login("+254700000006")
	if got := jwtClaim(t, tech, "scope"); got != "platform" {
		t.Fatalf("tech sign-in scope = %q, want platform", got)
	}
	// sessionWorkspace picks a tenant so tenant-scoped routes still work.
	if got := jwtClaim(t, tech, "sacco"); got == "0" {
		t.Fatalf("tech sign-in sacco = 0, want an active tenant")
	}
	code, body = doJSON(t, h, http.MethodPost, "/v1/auth/switch-workspace",
		map[string]any{"workspace": "platform"},
		map[string]string{"Authorization": "Bearer " + tech})
	if code != http.StatusOK {
		t.Fatalf("tech switch = %d %v", code, body)
	}
	switched, _ := body["access_token"].(string)
	code, body = doJSON(t, h, http.MethodGet, "/v1/admin/saccos", nil,
		map[string]string{"Authorization": "Bearer " + switched})
	if code != http.StatusOK {
		t.Fatalf("switched tech admin/saccos = %d %v", code, body)
	}
}
