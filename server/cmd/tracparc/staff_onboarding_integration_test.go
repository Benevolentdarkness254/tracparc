//go:build integration

// Staff onboarding (D19): only an ops manager (own SACCO) or TracPrac's
// tech_admin (any SACCO) may grant a SACCO role, and the grant is a
// phone-bound invitation that still needs an OTP to accept.
package main

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"tracparc/server/internal/db"
)

func inviteStaff(t *testing.T, h http.Handler, headers map[string]string, body map[string]any) map[string]any {
	t.Helper()
	code, resp := doJSON(t, h, http.MethodPost, "/v1/admin/staff/invitations", body, headers)
	if code != http.StatusCreated {
		t.Fatalf("create invitation = %d %v", code, resp)
	}
	return resp
}

func findInvitation(t *testing.T, list map[string]any, id int64) map[string]any {
	t.Helper()
	rows, _ := list["invitations"].([]any)
	for _, raw := range rows {
		row, _ := raw.(map[string]any)
		if got, _ := row["id"].(float64); int64(got) == id {
			return row
		}
	}
	t.Fatalf("invitation %d not in list: %v", id, list)
	return nil
}

// The whole ladder: an ops manager invites a depot handler, the invitee
// proves the phone, accepts, works, and is retired — with the invitation and
// membership rows kept as history.
func TestIntegration_StaffInvitationLifecycle(t *testing.T) {
	dev := newTestRouter()
	jwt := newOnboardingRouter(t)
	phone := freshPhone()

	inv := inviteStaff(t, dev, opsHeaders(), map[string]any{
		"phone": phone,
		"name":  "New Depot Handler",
		"role":  "depot_handler",
	})
	invID := int64(inv["id"].(float64))
	token, _ := inv["token"].(string)
	if token == "" {
		t.Fatalf("invitation has no token: %v", inv)
	}

	code, list := doJSON(t, dev, http.MethodGet, "/v1/admin/staff/invitations", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("list invitations = %d %v", code, list)
	}
	row := findInvitation(t, list, invID)
	if got, _ := row["status"].(string); got != "pending" {
		t.Fatalf("new invitation status = %v", row["status"])
	}

	code, otp := doJSON(t, jwt, http.MethodPost, "/v1/auth/staff/otp",
		map[string]any{"token": token}, nil)
	if code != http.StatusAccepted {
		t.Fatalf("invitation otp = %d %v", code, otp)
	}
	if got, _ := otp["phone_hint"].(string); got == "" {
		t.Fatalf("invitation otp has no phone hint: %v", otp)
	}

	// The code is never in the response; seed the known value for the test.
	seedCode(t, phone, "654321", "invitation")
	code, accepted := doJSON(t, jwt, http.MethodPost, "/v1/auth/staff/accept",
		map[string]any{"token": token, "code": "654321"}, nil)
	if code != http.StatusCreated {
		t.Fatalf("accept invitation = %d %v", code, accepted)
	}
	if got, _ := accepted["role"].(string); got != "depot_handler" {
		t.Fatalf("accepted role = %v", accepted["role"])
	}
	if got, _ := accepted["scope"].(string); got != "tenant" {
		t.Fatalf("accepted scope = %v", accepted["scope"])
	}
	access, _ := accepted["access_token"].(string)
	if access == "" {
		t.Fatalf("accept returned no access token: %v", accepted)
	}

	// The new session is the staff role at the inviting SACCO.
	code, memberships := doJSON(t, jwt, http.MethodGet, "/v1/my/memberships", nil,
		map[string]string{"Authorization": "Bearer " + access})
	if code != http.StatusOK {
		t.Fatalf("accepted memberships = %d %v", code, memberships)
	}
	ms, _ := memberships["memberships"].([]any)
	if len(ms) != 1 {
		t.Fatalf("accepted staff should have one membership: %v", memberships)
	}
	m, _ := ms[0].(map[string]any)
	if got, _ := m["role"].(string); got != "depot_handler" {
		t.Fatalf("membership role = %v", m["role"])
	}

	ctx := context.Background()
	var userID int64
	var source string
	var invitationID *int64
	err := db.WithTx(ctx, testPool, 1, func(tx db.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT u.id, m.source, m.invitation_id
			FROM users u JOIN sacco_memberships m ON m.user_id = u.id
			WHERE u.phone = $1 AND m.sacco_id = 1`, phone).
			Scan(&userID, &source, &invitationID)
	})
	if err != nil {
		t.Fatalf("read accepted staff: %v", err)
	}
	if source != "invitation" || invitationID == nil || *invitationID != invID {
		t.Fatalf("membership provenance = source %q invitation %v", source, invitationID)
	}

	// A second acceptance is refused: the invitation is single-use.
	seedCode(t, phone, "111222", "invitation")
	code, body := doJSON(t, jwt, http.MethodPost, "/v1/auth/staff/accept",
		map[string]any{"token": token, "code": "111222"}, nil)
	if code != http.StatusNotFound {
		t.Fatalf("second accept = %d %v, want 404", code, body)
	}

	// Retiring ends the belonging, not the person.
	code, body = doJSON(t, dev, http.MethodPost,
		fmt.Sprintf("/v1/admin/staff/retire/%d", userID), map[string]any{}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("retire staff = %d %v", code, body)
	}
	var retired bool
	var status string
	err = db.WithTx(ctx, testPool, 1, func(tx db.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT m.retired_at IS NOT NULL, m.status
			FROM sacco_memberships m
			WHERE m.user_id = $1 AND m.sacco_id = 1`, userID).Scan(&retired, &status)
	})
	if err != nil {
		t.Fatalf("read retired membership: %v", err)
	}
	if !retired || status != "retired" {
		t.Fatalf("membership after retire = retired %v status %q", retired, status)
	}
}

// Authority is a ladder: an ops manager grants only the roles below them and
// only inside their own SACCO; a tech admin may grant any SACCO role anywhere.
func TestIntegration_StaffInvitationAuthorization(t *testing.T) {
	dev := newTestRouter()

	for _, role := range []string{"tech_admin", "customer", "parcel_ops_manager"} {
		code, body := doJSON(t, dev, http.MethodPost, "/v1/admin/staff/invitations",
			map[string]any{"phone": freshPhone(), "name": "Not Allowed", "role": role},
			opsHeaders())
		if code != http.StatusBadRequest {
			t.Fatalf("ops invite %s = %d %v, want 400", role, code, body)
		}
	}

	code, body := doJSON(t, dev, http.MethodPost, "/v1/admin/staff/invitations",
		map[string]any{"phone": freshPhone(), "name": "Crew Invite", "role": "observer"},
		crewHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("crew invite = %d %v, want 403", code, body)
	}

	// A tech admin works across SACCOs: the body names the target.
	phone := freshPhone()
	techInv := inviteStaff(t, dev, techAdminHeaders(), map[string]any{
		"phone": phone, "name": "Rift Valley Ops", "role": "parcel_ops_manager", "sacco_id": 2,
	})
	techID := int64(techInv["id"].(float64))

	code, list := doJSON(t, dev, http.MethodGet, "/v1/admin/staff/invitations?sacco_id=2", nil, techAdminHeaders())
	if code != http.StatusOK {
		t.Fatalf("tech list sacco 2 = %d %v", code, list)
	}
	row := findInvitation(t, list, techID)
	if got, _ := row["role"].(string); got != "parcel_ops_manager" {
		t.Fatalf("tech invitation role = %v", row["role"])
	}

	// An ops manager cannot reach into another SACCO, even with a body id.
	code, body = doJSON(t, dev, http.MethodPost, "/v1/admin/staff/invitations",
		map[string]any{"phone": freshPhone(), "name": "Cross Tenant", "role": "observer", "sacco_id": 2},
		opsHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("ops cross-SACCO invite = %d %v, want 403", code, body)
	}

	// One pending invitation per phone per SACCO.
	dupPhone := freshPhone()
	first := inviteStaff(t, dev, opsHeaders(), map[string]any{
		"phone": dupPhone, "name": "First Invite", "role": "observer",
	})
	code, body = doJSON(t, dev, http.MethodPost, "/v1/admin/staff/invitations",
		map[string]any{"phone": dupPhone, "name": "Second Invite", "role": "observer"},
		opsHeaders())
	if code != http.StatusConflict {
		t.Fatalf("duplicate invitation = %d %v, want 409", code, body)
	}

	// Revoke is idempotent in effect but the second call has nothing to do.
	firstID := int64(first["id"].(float64))
	code, body = doJSON(t, dev, http.MethodPost,
		fmt.Sprintf("/v1/admin/staff/invitations/%d/revoke", firstID), map[string]any{}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("revoke = %d %v", code, body)
	}
	code, _ = doJSON(t, dev, http.MethodPost,
		fmt.Sprintf("/v1/admin/staff/invitations/%d/revoke", firstID), map[string]any{}, opsHeaders())
	if code != http.StatusNotFound {
		t.Fatalf("second revoke = %d, want 404", code)
	}
}

// D17's lock: a person may hold a STAFF role at only one SACCO. Joseph is
// already crew at SACCO 1, so accepting a depot-handler invitation at SACCO 2
// must be refused — a customer membership elsewhere would be fine.
func TestIntegration_StaffRoleLockedToOneSacco(t *testing.T) {
	dev := newTestRouter()
	jwt := newOnboardingRouter(t)

	// A refused acceptance rolls its transaction back, so a pending row from
	// an earlier run survives. Revoke it so the test is repeatable without a
	// database reset.
	ctx := context.Background()
	_ = db.WithTx(ctx, testPool, 2, func(tx db.Tx) error {
		_, err := tx.Exec(ctx, `
			UPDATE staff_invitations SET revoked_at = now()
			 WHERE sacco_id = 2 AND phone = $1
			   AND accepted_at IS NULL AND revoked_at IS NULL`,
			"+254700000002")
		return err
	})

	inv := inviteStaff(t, dev, techAdminHeaders(), map[string]any{
		"phone": "+254700000002", "name": "Joseph Kimani",
		"role": "depot_handler", "sacco_id": 2,
	})
	token, _ := inv["token"].(string)
	seedCode(t, "+254700000002", "654321", "invitation")
	code, body := doJSON(t, jwt, http.MethodPost, "/v1/auth/staff/accept",
		map[string]any{"token": token, "code": "654321"}, nil)
	if code != http.StatusForbidden {
		t.Fatalf("second-SACCO staff role = %d %v, want 403", code, body)
	}
	if got, _ := body["error"].(string); !strings.Contains(got, "another SACCO") {
		t.Fatalf("lock error = %v", body["error"])
	}
}

// An existing customer invited as staff is promoted in place: one membership,
// the invited role, source 'invitation'.
func TestIntegration_StaffInvitationUpgradesCustomer(t *testing.T) {
	dev := newTestRouter()
	jwt := newOnboardingRouter(t)
	phone := freshPhone()

	signupCustomer(t, jwt, phone, "Customer Becoming Staff", 1)
	inv := inviteStaff(t, dev, opsHeaders(), map[string]any{
		"phone": phone, "name": "Customer Becoming Staff", "role": "observer",
	})
	token, _ := inv["token"].(string)
	seedCode(t, phone, "654321", "invitation")
	code, body := doJSON(t, jwt, http.MethodPost, "/v1/auth/staff/accept",
		map[string]any{"token": token, "code": "654321"}, nil)
	if code != http.StatusOK {
		t.Fatalf("customer accept = %d %v", code, body)
	}
	if got, _ := body["role"].(string); got != "observer" {
		t.Fatalf("promoted role = %v", body["role"])
	}

	ctx := context.Background()
	var count int
	var role, source string
	err := db.WithTx(ctx, testPool, 1, func(tx db.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT count(*), min(r.name), min(m.source)
			FROM sacco_memberships m
			JOIN roles r ON r.id = m.role_id
			JOIN users u ON u.id = m.user_id
			WHERE u.phone = $1 AND m.sacco_id = 1`, phone).
			Scan(&count, &role, &source)
	})
	if err != nil {
		t.Fatalf("read promoted membership: %v", err)
	}
	if count != 1 || role != "observer" || source != "invitation" {
		t.Fatalf("promoted membership = count %d role %q source %q", count, role, source)
	}
}

// The SACCO's public face is edited by its ops manager (or platform staff),
// and the counter link is derived from the stable slug.
func TestIntegration_SaccoProfileAndOnboardingLink(t *testing.T) {
	dev := newTestRouter()

	code, original := doJSON(t, dev, http.MethodGet, "/v1/admin/sacco/profile", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("get profile = %d %v", code, original)
	}
	// Restore the seed profile even if an assertion below fails: public
	// signup is on for the other onboarding tests.
	defer func() {
		doJSON(t, dev, http.MethodPut, "/v1/admin/sacco/profile", map[string]any{
			"name":          "Test Umoja Shuttle",
			"tagline":       "",
			"contact_phone": "",
			"public_signup": true,
		}, opsHeaders())
	}()

	code, updated := doJSON(t, dev, http.MethodPut, "/v1/admin/sacco/profile", map[string]any{
		"name":          "Test Umoja Shuttle",
		"tagline":       "Parcels across the Rift",
		"contact_phone": "+254711000111",
		"public_signup": false,
	}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("put profile = %d %v", code, updated)
	}
	if got, _ := updated["tagline"].(string); got != "Parcels across the Rift" {
		t.Fatalf("updated tagline = %v", updated["tagline"])
	}
	if got, _ := updated["public_signup"].(bool); got {
		t.Fatalf("public_signup should be off: %v", updated)
	}

	// The anonymous profile reflects the edit immediately.
	code, public := doJSON(t, dev, http.MethodGet, "/v1/saccos/test-umoja-shuttle", nil, nil)
	if code != http.StatusOK {
		t.Fatalf("public profile = %d %v", code, public)
	}
	if got, _ := public["contact_phone"].(string); got != "+254711000111" {
		t.Fatalf("public contact = %v", public["contact_phone"])
	}

	code, link := doJSON(t, dev, http.MethodGet, "/v1/admin/sacco/onboarding-link", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("onboarding link = %d %v", code, link)
	}
	if got, _ := link["path"].(string); got != "/s/test-umoja-shuttle" {
		t.Fatalf("onboarding path = %v", link["path"])
	}

	// The profile is staff-only.
	code, _ = doJSON(t, dev, http.MethodGet, "/v1/admin/sacco/profile", nil, crewHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("crew profile = %d, want 403", code)
	}

	// Platform staff can read another SACCO by naming it.
	code, other := doJSON(t, dev, http.MethodGet, "/v1/admin/sacco/profile?sacco_id=2", nil, techAdminHeaders())
	if code != http.StatusOK {
		t.Fatalf("tech profile sacco 2 = %d %v", code, other)
	}
	if got, _ := other["name"].(string); got != "Test Rift Valley Express" {
		t.Fatalf("tech profile sacco 2 name = %v", other["name"])
	}
}
