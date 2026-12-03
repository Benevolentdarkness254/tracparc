//go:build integration

package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"tracparc/server/internal/config"
)

// The everyday sign-in (ANCHOR §17 D10) must work for the demo accounts with
// the shared password. A demo should not depend on reading a one-time code
// out of a server log while presenting, so the demo accounts carry one shared
// credential — seeded by tests/fixtures/demo_password.sql, which the
// `make db-test-reset` target applies.
//
// If this test fails with 401 on a freshly reset database, the credential file
// was not applied; run `make db-test-reset` (or `make demo-password`).
const demoPassword = "tracparc2026"

func TestIntegration_DemoPasswordLogin(t *testing.T) {
	// The access token is signed with the env secret, not the router config.
	t.Setenv("TRACPARC_JWT_SECRET", "integration-secret")
	h := newLoginRouter()

	cases := []struct {
		phone string
		role  string
	}{
		{"+254700000001", "parcel_ops_manager"},
		{"+254700000002", "vehicle_crew"},
		{"+254700000004", "customer"},
		{"+254700000005", "depot_handler"},
		{"+254700000006", "tech_admin"},
	}
	for _, c := range cases {
		code, body := doJSON(t, h, http.MethodPost, "/v1/auth/login",
			map[string]any{"phone": c.phone, "password": demoPassword}, nil)
		if code != http.StatusOK {
			t.Fatalf("login %s = %d %v", c.phone, code, body)
		}
		token, _ := body["access_token"].(string)
		if token == "" {
			t.Fatalf("login %s returned no access token: %v", c.phone, body)
		}
		if got := jwtRole(t, token); got != c.role {
			t.Fatalf("login %s role = %q, want %q", c.phone, got, c.role)
		}
		if _, ok := body["refresh_token"].(string); !ok {
			t.Fatalf("login %s returned no refresh token: %v", c.phone, body)
		}
	}
}

// A wrong password must be refused without telling the caller which half was
// wrong — the demo credential is only a convenience, never a hole.
func TestIntegration_DemoPasswordLoginRejectsWrongPassword(t *testing.T) {
	t.Setenv("TRACPARC_JWT_SECRET", "integration-secret")
	h := newLoginRouter()

	code, body := doJSON(t, h, http.MethodPost, "/v1/auth/login",
		map[string]any{"phone": "+254700000001", "password": "not-the-demo-password"}, nil)
	if code != http.StatusUnauthorized {
		t.Fatalf("wrong password = %d %v, want 401", code, body)
	}
	if body["access_token"] != nil {
		t.Fatalf("wrong password returned a token: %v", body)
	}
}

// newLoginRouter builds the real router with the re-verification window set
// the way config.Load() sets it in production (30 days). The shared test
// router leaves it at zero, which would make every password login demand a
// fresh one-time code — the very fallback this demo credential removes.
func newLoginRouter() http.Handler {
	return NewRouter(config.Config{
		DevAuth:          true,
		DisableRateLimit: true,
		HTTPAddr:         ":0",
		ReauthMaxAgeDays: 30,
	}, testPool)
}

// jwtRole reads the role claim out of an access token. The token is not
// verified here — the test asserts who the server decided the caller is, so
// it decodes the payload rather than re-implementing signature checks.
func jwtRole(t *testing.T, token string) string {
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
	role, _ := claims["role"].(string)
	return role
}
