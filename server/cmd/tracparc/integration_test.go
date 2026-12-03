//go:build integration

// Integration tests exercise the REAL router (NewRouter) in-process against a
// dedicated tracparc_test database via httptest — no network, no divergent
// "test routes". The database must be freshly migrated + seeded from
// tests/fixtures/seed.sql (see tests/README.md and the root Makefile's
// test-integration target). Build tag `integration` keeps these out of the
// normal `go test ./...` unit run.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"testing"

	"tracparc/server/internal/config"
	"tracparc/server/internal/db"
)

var testPool *db.Pool

func TestMain(m *testing.M) {
	url := os.Getenv("TRACPARC_TEST_DATABASE_URL")
	if url == "" {
		url = "postgres://tracparc_app@localhost:5432/tracparc_test?sslmode=disable"
	}
	ctx := context.Background()
	pool, err := db.Connect(ctx, url)
	if err != nil {
		panic("integration DB unavailable (create + seed tracparc_test): " + err.Error())
	}
	testPool = pool
	code := m.Run()
	pool.Close()
	os.Exit(code)
}

func newTestRouter() http.Handler {
	return NewRouter(config.Config{
		DevAuth:          true,
		DisableRateLimit: true,
		HTTPAddr:         ":0",
	}, testPool)
}

func doJSON(t *testing.T, h http.Handler, method, path string, body any, headers map[string]string) (int, map[string]any) {
	t.Helper()
	var buf *bytes.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		buf = bytes.NewReader(b)
	} else {
		buf = bytes.NewReader(nil)
	}
	req := httptest.NewRequest(method, path, buf)
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var decoded map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &decoded)
	return rec.Code, decoded
}

func opsHeaders() map[string]string {
	return map[string]string{"X-User-Id": "1", "X-Sacco-Id": "1", "X-Role": "parcel_ops_manager"}
}

// customerHeaders are the DevAuth headers for the seeded CUSTOMER (Grace).
// The role is 'customer' (D17): one person sends AND receives, so there is
// no separate 'sender' role any more — 'sender' survives only as a derived
// per-parcel label.
func customerHeaders() map[string]string {
	return map[string]string{"X-User-Id": "3", "X-Sacco-Id": "1", "X-Role": "customer"}
}
func crewHeaders() map[string]string {
	return map[string]string{"X-User-Id": "2", "X-Sacco-Id": "1", "X-Role": "vehicle_crew"}
}

func TestIntegration_Health(t *testing.T) {
	h := newTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Body.String() != "ok" {
		t.Fatalf("health = %d %q", rec.Code, rec.Body.String())
	}
}

func TestIntegration_AuthOTPRequest(t *testing.T) {
	h := newTestRouter()
	code, body := doJSON(t, h, http.MethodPost, "/v1/auth/otp",
		map[string]any{"phone": freshPhone()}, nil)
	if code != http.StatusAccepted {
		t.Fatalf("otp = %d %v", code, body)
	}
	if body["status"] != "code sent" {
		t.Fatalf("otp body = %v", body)
	}
}

func TestIntegration_ParcelLifecycle(t *testing.T) {
	h := newTestRouter()

	// Register a parcel (ops manager) — the server also appends the
	// registered custody event, so public tracking works immediately.
	code, body := doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
		"route_id":        1,
		"sender_name":     "Grace Wanjiru",
		"sender_phone":    "+254700000004",
		"recipient_name":  "Test Recipient",
		"recipient_phone": "+254700000099",
	}, opsHeaders())
	if code != http.StatusCreated {
		t.Fatalf("register = %d %v", code, body)
	}
	parcelCode, ok := body["code"].(string)
	if !ok || len(parcelCode) == 0 {
		t.Fatalf("register body = %v", body)
	}
	id, ok := body["id"].(float64)
	if !ok || id <= 0 {
		t.Fatalf("register id = %v", body["id"])
	}

	// Staff read sees the numeric id and the actor-bearing timeline.
	code, body = doJSON(t, h, http.MethodGet, "/v1/parcels/"+parcelCode, nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("get parcel = %d %v", code, body)
	}
	if body["id"] == nil || body["status"] == nil {
		t.Fatalf("get parcel body = %v", body)
	}

	// Public track is stripped — no actor identity leaked.
	code, body = doJSON(t, h, http.MethodGet, "/v1/track/"+parcelCode, nil, nil)
	if code != http.StatusOK {
		t.Fatalf("public track = %d %v", code, body)
	}
	if tl, ok := body["timeline"].([]any); ok && len(tl) > 0 {
		if first, ok := tl[0].(map[string]any); ok {
			if _, leaked := first["actor_name"]; leaked {
				t.Fatal("public timeline leaked actor_name")
			}
		}
	}
}

func TestIntegration_RoleGates(t *testing.T) {
	h := newTestRouter()

	// Crew may post positions.
	code, body := doJSON(t, h, http.MethodPost, "/v1/positions", map[string]any{
		"positions": []any{
			map[string]any{"vehicle_id": 1, "lat": -1.29, "lon": 36.82, "recorded_at": "2026-11-18T10:00:00Z"},
		},
	}, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("positions by crew = %d %v", code, body)
	}

	// Sender may NOT post positions (403).
	code, body = doJSON(t, h, http.MethodPost, "/v1/positions", map[string]any{
		"positions": []any{
			map[string]any{"vehicle_id": 1, "lat": -1.29, "lon": 36.82, "recorded_at": "2026-11-18T10:01:00Z"},
		},
	}, customerHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("positions by sender = %d %v", code, body)
	}

	// Sender may NOT read CRM (403); observer MAY read analytics (200).
	code, _ = doJSON(t, h, http.MethodGet, "/v1/crm/tiers", nil, customerHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("crm by sender = %d", code)
	}
	code, body = doJSON(t, h, http.MethodGet, "/v1/analytics", nil,
		map[string]string{"X-User-Id": "1", "X-Sacco-Id": "1", "X-Role": "observer"})
	if code != http.StatusOK || body["tiles"] == nil {
		t.Fatalf("analytics by observer = %d %v", code, body)
	}
}

func TestIntegration_Unauthenticated(t *testing.T) {
	h := newTestRouter()
	code, _ := doJSON(t, h, http.MethodGet, "/v1/my/parcels", nil, nil)
	if code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated my/parcels = %d", code)
	}
}

// activeConfigRows reads the live mirror through the same endpoint the client
// pickers use, so these tests assert what downstream code actually sees.
func activeConfigRows(t *testing.T, h http.Handler, domain string) []any {
	t.Helper()
	code, body := doJSON(t, h, http.MethodGet, "/v1/config/"+domain, nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("GET config/%s = %d %v", domain, code, body)
	}
	rows, ok := body["rows"].([]any)
	if !ok {
		t.Fatalf("config/%s rows = %v", domain, body["rows"])
	}
	return rows
}

// configRowValue finds one row by all of its identifying fields (string
// comparison) and returns the requested field.
func configRowValue(t *testing.T, rows []any, match map[string]string, field string) string {
	t.Helper()
	for _, raw := range rows {
		r, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		found := true
		for k, v := range match {
			if r[k] != v {
				found = false
				break
			}
		}
		if found {
			s, _ := r[field].(string)
			return s
		}
	}
	t.Fatalf("no config row matching %v in %v", match, rows)
	return ""
}

func TestIntegration_ManualConfigRateEdit(t *testing.T) {
	h := newTestRouter()

	// ValidateAll enforces D1 completeness within the submitted batch, so
	// editing one cell means resubmitting the whole Kisumu destination grid.
	// Restore the seeded fee afterwards so other tests still see 450.
	t.Cleanup(func() {
		restore := map[string]any{"rows": []map[string]string{
			{"destination": "Kisumu", "size_class": "small", "fee": "450"},
			{"destination": "Kisumu", "size_class": "medium", "fee": "650"},
			{"destination": "Kisumu", "size_class": "large", "fee": "950"},
		}}
		code, body := doJSON(t, h, http.MethodPut, "/v1/config/rates", restore, opsHeaders())
		if code != http.StatusOK {
			t.Errorf("restore rate = %d %v", code, body)
		}
	})

	code, body := doJSON(t, h, http.MethodPut, "/v1/config/rates", map[string]any{
		"rows": []map[string]string{
			{"destination": "Kisumu", "size_class": "small", "fee": "451"},
			{"destination": "Kisumu", "size_class": "medium", "fee": "650"},
			{"destination": "Kisumu", "size_class": "large", "fee": "950"},
		},
	}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("edit rate = %d %v", code, body)
	}
	if body["updated"] != float64(3) {
		t.Fatalf("updated = %v (one complete destination grid = 3 rows)", body["updated"])
	}

	got := configRowValue(t, activeConfigRows(t, h, "rates"),
		map[string]string{"destination": "Kisumu", "size_class": "small"}, "fee")
	fee, err := strconv.ParseFloat(got, 64)
	if err != nil || fee != 451 {
		t.Fatalf("GET rates Kisumu/small fee = %q (want 451)", got)
	}
}

func TestIntegration_ManualConfigRouteEdit(t *testing.T) {
	h := newTestRouter()

	// Seed route 1 is Nairobi -> Kisumu with ["Nakuru","Kericho"]; add the
	// final stage and put it back when the test finishes.
	t.Cleanup(func() {
		code, body := doJSON(t, h, http.MethodPut, "/v1/config/routes", map[string]any{
			"rows": []map[string]string{{
				"origin": "Nairobi", "destination": "Kisumu",
				"stages": `["Nakuru","Kericho"]`,
			}},
		}, opsHeaders())
		if code != http.StatusOK {
			t.Errorf("restore route = %d %v", code, body)
		}
	})

	code, body := doJSON(t, h, http.MethodPut, "/v1/config/routes", map[string]any{
		"rows": []map[string]string{{
			"origin": "Nairobi", "destination": "Kisumu",
			"stages": `["Nakuru","Kericho","Kisumu"]`,
		}},
	}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("edit route = %d %v", code, body)
	}
	if body["updated"] != float64(1) {
		t.Fatalf("updated = %v", body["updated"])
	}

	got := configRowValue(t, activeConfigRows(t, h, "routes"),
		map[string]string{"origin": "Nairobi", "destination": "Kisumu"}, "stages")
	var stages []string
	if err := json.Unmarshal([]byte(got), &stages); err != nil {
		t.Fatalf("decode stages %q: %v", got, err)
	}
	if len(stages) != 3 || stages[2] != "Kisumu" {
		t.Fatalf("GET routes stages = %q (want 3 stages ending in Kisumu)", got)
	}
}

func TestIntegration_ManualConfigRoleGate(t *testing.T) {
	h := newTestRouter()
	code, body := doJSON(t, h, http.MethodPut, "/v1/config/rates", map[string]any{
		"rows": []map[string]string{
			{"destination": "Kisumu", "size_class": "small", "fee": "450"},
			{"destination": "Kisumu", "size_class": "medium", "fee": "650"},
			{"destination": "Kisumu", "size_class": "large", "fee": "950"},
		},
	}, customerHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("PUT config/rates by sender = %d %v", code, body)
	}
}

func TestIntegration_ManualConfigInvalidRate(t *testing.T) {
	h := newTestRouter()
	for _, tc := range []struct {
		name string
		row  map[string]string
	}{
		{"zero fee", map[string]string{"destination": "Kisumu", "size_class": "small", "fee": "0"}},
		{"missing size", map[string]string{"destination": "Kisumu", "fee": "450"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			code, body := doJSON(t, h, http.MethodPut, "/v1/config/rates",
				map[string]any{"rows": []map[string]string{tc.row}}, opsHeaders())
			if code != http.StatusBadRequest {
				t.Fatalf("PUT invalid rate (%s) = %d %v", tc.name, code, body)
			}
			if body["error"] == nil {
				t.Fatalf("invalid rate error missing: %v", body)
			}
		})
	}
}

// unretireConfig restores a retired seed row directly in tracparc_test. There
// is deliberately no un-retire endpoint (D2 makes retirement terminal through
// the API), so cleanup must reset retired_at in the DB. Doing it here rather
// than re-PUTting the row matters: PUT sees no active key and would INSERT a
// new id while the retired seed row stayed as history, and other tests still
// reference the original ids (parcel registration uses route_id=1).
func unretireConfig(t *testing.T, table, predicate string, args ...any) {
	t.Helper()
	ctx := context.Background()
	err := db.WithTx(ctx, testPool, 1, func(tx db.Tx) error {
		_, err := tx.Exec(ctx,
			fmt.Sprintf("UPDATE %s SET retired_at=NULL WHERE sacco_id=1 AND %s", table, predicate),
			args...)
		return err
	})
	if err != nil {
		t.Errorf("restore %s: %v", table, err)
	}
}

// rateRowsByDestination reads the quoted grid through the client's /v1/rates
// endpoint, grouped by destination, so assertions describe what dispatch sees.
func rateRowsByDestination(t *testing.T, h http.Handler) map[string][]map[string]any {
	t.Helper()
	code, body := doJSON(t, h, http.MethodGet, "/v1/rates", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("GET rates = %d %v", code, body)
	}
	raw, ok := body["rates"].([]any)
	if !ok {
		t.Fatalf("rates = %v", body["rates"])
	}
	out := map[string][]map[string]any{}
	for _, item := range raw {
		row, ok := item.(map[string]any)
		if !ok {
			continue
		}
		dest, _ := row["destination"].(string)
		out[dest] = append(out[dest], row)
	}
	return out
}

func TestIntegration_RetireConfigRoute(t *testing.T) {
	h := newTestRouter()
	t.Cleanup(func() {
		unretireConfig(t, "routes", "origin=$1 AND destination=$2", "Nairobi", "Kisumu")
	})

	code, body := doJSON(t, h, http.MethodPost, "/v1/config/routes/retire", map[string]any{
		"rows": []map[string]string{{"origin": "Nairobi", "destination": "Kisumu"}},
	}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("retire route = %d %v", code, body)
	}
	if body["retired"] != float64(1) {
		t.Fatalf("retired = %v", body["retired"])
	}
	for _, raw := range activeConfigRows(t, h, "routes") {
		r, ok := raw.(map[string]any)
		if !ok {
			t.Fatalf("route row = %v", raw)
		}
		if r["origin"] == "Nairobi" && r["destination"] == "Kisumu" {
			t.Fatalf("retired route still active: %v", r)
		}
	}
}

func TestIntegration_RetireConfigOneRateCellRejected(t *testing.T) {
	h := newTestRouter()

	// D1: taking out one cell would leave Kisumu unquotable, so the whole
	// request must be rejected before any UPDATE runs.
	code, body := doJSON(t, h, http.MethodPost, "/v1/config/rates/retire", map[string]any{
		"rows": []map[string]string{{"destination": "Kisumu", "size_class": "small"}},
	}, opsHeaders())
	if code != http.StatusBadRequest {
		t.Fatalf("retire one rate cell = %d %v", code, body)
	}
	if body["error"] == nil {
		t.Fatalf("rate completeness error missing: %v", body)
	}
	if got := len(rateRowsByDestination(t, h)["Kisumu"]); got != 3 {
		t.Fatalf("Kisumu grid after rejection = %d cells (want 3)", got)
	}
}

func TestIntegration_RetireConfigRateDestination(t *testing.T) {
	h := newTestRouter()

	// A second complete destination proves the retire is scoped to one grid:
	// after Kisumu is removed, Mombasa must still quote all three sizes (D1).
	code, body := doJSON(t, h, http.MethodPut, "/v1/config/rates", map[string]any{
		"rows": []map[string]string{
			{"destination": "Mombasa", "size_class": "small", "fee": "400"},
			{"destination": "Mombasa", "size_class": "medium", "fee": "600"},
			{"destination": "Mombasa", "size_class": "large", "fee": "800"},
		},
	}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("seed Mombasa grid = %d %v", code, body)
	}
	t.Cleanup(func() {
		unretireConfig(t, "price_rates", "destination=$1", "Kisumu")
		// Mombasa was created by this test, not seeded: removing it is safe.
		// Seed rows are only ever un-retired (D2); this row has no custody
		// references because rates are quoted, never stored on an event.
		err := db.WithTx(context.Background(), testPool, 1, func(tx db.Tx) error {
			_, err := tx.Exec(context.Background(),
				`DELETE FROM price_rates WHERE sacco_id=1 AND destination='Mombasa'`)
			return err
		})
		if err != nil {
			t.Errorf("remove Mombasa fixture: %v", err)
		}
	})

	code, body = doJSON(t, h, http.MethodPost, "/v1/config/rates/retire", map[string]any{
		"rows": []map[string]string{
			{"destination": "Kisumu", "size_class": "small"},
			{"destination": "Kisumu", "size_class": "medium"},
			{"destination": "Kisumu", "size_class": "large"},
		},
	}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("retire rate grid = %d %v", code, body)
	}
	if body["retired"] != float64(3) {
		t.Fatalf("retired = %v", body["retired"])
	}

	rates := rateRowsByDestination(t, h)
	if got := len(rates["Kisumu"]); got != 0 {
		t.Fatalf("Kisumu still quoted: %v", rates["Kisumu"])
	}
	if got := len(rates["Mombasa"]); got != 3 {
		t.Fatalf("Mombasa grid damaged: %v", rates["Mombasa"])
	}
	for _, want := range []struct {
		size string
		fee  float64
	}{{"small", 400}, {"medium", 600}, {"large", 800}} {
		found := false
		for _, r := range rates["Mombasa"] {
			fee, _ := r["fee"].(float64)
			if r["size_class"] == want.size && fee == want.fee {
				found = true
			}
		}
		if !found {
			t.Fatalf("Mombasa %s/%v missing in %v", want.size, want.fee, rates["Mombasa"])
		}
	}
}

func TestIntegration_RetireConfigRoleGate(t *testing.T) {
	h := newTestRouter()
	code, body := doJSON(t, h, http.MethodPost, "/v1/config/routes/retire", map[string]any{
		"rows": []map[string]string{{"origin": "Nairobi", "destination": "Kisumu"}},
	}, customerHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("retire route by sender = %d %v", code, body)
	}
	// The gate runs before any write, so the seeded route is still quoted.
	found := false
	for _, raw := range activeConfigRows(t, h, "routes") {
		r, ok := raw.(map[string]any)
		if !ok {
			t.Fatalf("route row = %v", raw)
		}
		if r["origin"] == "Nairobi" && r["destination"] == "Kisumu" {
			found = true
		}
	}
	if !found {
		t.Fatal("sender retire changed the seeded route")
	}
}
