//go:build integration

// The account area and the technical issue queue.
//
// A signed-in user sees their own details and can file a technical problem
// report; the technical administrators and the parcel operations manager read
// the queue. A report is append-only and never touches the custody log.
package main

import (
	"net/http"
	"testing"
)

// techAdminHeaders is the technical administrator — the staff role that
// reads the issue queue. DevAuth trusts the headers, so the role is declared
// by the caller; the seeded ops manager (user 1) stands in for the admin
// account because the fixture has no tech_admin user of its own.
func techAdminHeaders() map[string]string {
	return map[string]string{"X-User-Id": "1", "X-Sacco-Id": "1", "X-Role": "tech_admin"}
}

// findIssueReport finds one report in a queue response. The suite shares one
// database, so the queue holds reports from other tests too — the id is what
// identifies the report under test.
func findIssueReport(t *testing.T, body map[string]any, id int64) map[string]any {
	t.Helper()
	reports, _ := body["reports"].([]any)
	for _, item := range reports {
		row, _ := item.(map[string]any)
		if row == nil {
			continue
		}
		if got, _ := row["id"].(float64); int64(got) == id {
			return row
		}
	}
	return nil
}

// A sender files a report and the ops manager finds it in the queue.
func TestIntegration_IssueReportReachesTheTechnicalQueue(t *testing.T) {
	h := newTestRouter()

	code, body := doJSON(t, h, http.MethodPost, "/v1/issue-reports", map[string]any{
		"category":    "bug",
		"subject":     "Sync stuck",
		"details":     "The outbox says pending forever",
		"app_version": "1.0.0",
		"device":      "Android 14",
	}, senderHeaders())
	if code != http.StatusCreated {
		t.Fatalf("issue report = %d %v", code, body)
	}
	id, _ := body["id"].(float64)
	if id == 0 {
		t.Fatalf("issue report has no id: %v", body)
	}
	if _, ok := body["created_at"].(string); !ok {
		t.Fatalf("issue report has no created_at: %v", body)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/admin/issue-reports", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("issue queue = %d %v", code, body)
	}
	row := findIssueReport(t, body, int64(id))
	if row == nil {
		t.Fatalf("queue missing the report: %v", body)
	}
	if got, _ := row["category"].(string); got != "bug" {
		t.Fatalf("category = %v", row["category"])
	}
	if got, _ := row["subject"].(string); got != "Sync stuck" {
		t.Fatalf("subject = %v", row["subject"])
	}
	if got, _ := row["details"].(string); got != "The outbox says pending forever" {
		t.Fatalf("details = %v", row["details"])
	}
	if got, _ := row["reporter_name"].(string); got != "Grace Wanjiru" {
		t.Fatalf("reporter_name = %v", row["reporter_name"])
	}
	if got, _ := row["app_version"].(string); got != "1.0.0" {
		t.Fatalf("app_version = %v", row["app_version"])
	}

	// The technical administrator reads the same queue.
	code, body = doJSON(t, h, http.MethodGet, "/v1/admin/issue-reports", nil, techAdminHeaders())
	if code != http.StatusOK {
		t.Fatalf("tech admin queue = %d %v", code, body)
	}
	if findIssueReport(t, body, int64(id)) == nil {
		t.Fatalf("tech admin queue missing the report: %v", body)
	}

	// The version and the device are optional: a report filed without them
	// says "unknown", not "the empty string".
	code, body = doJSON(t, h, http.MethodPost, "/v1/issue-reports", map[string]any{
		"category": "network",
		"subject":  "No signal",
		"details":  "Sync never finishes at the depot",
	}, senderHeaders())
	if code != http.StatusCreated {
		t.Fatalf("issue report without a version = %d %v", code, body)
	}
	bare, _ := body["id"].(float64)
	code, body = doJSON(t, h, http.MethodGet, "/v1/admin/issue-reports", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("issue queue = %d %v", code, body)
	}
	row = findIssueReport(t, body, int64(bare))
	if row == nil {
		t.Fatalf("queue missing the report: %v", body)
	}
	if row["app_version"] != nil || row["device"] != nil {
		t.Fatalf("optional context is not null: %v", row)
	}
}

// The queue is not the customer's to browse.
func TestIntegration_SenderCannotReadTheIssueQueue(t *testing.T) {
	h := newTestRouter()
	code, body := doJSON(t, h, http.MethodGet, "/v1/admin/issue-reports", nil, senderHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("sender read the queue = %d %v", code, body)
	}
}

// A report that says nothing useful is not a report.
func TestIntegration_IssueReportValidation(t *testing.T) {
	h := newTestRouter()
	for _, tc := range []struct {
		name    string
		payload map[string]any
	}{
		{"unknown category", map[string]any{
			"category": "catastrophe", "subject": "Sync stuck", "details": "It broke"}},
		{"empty category", map[string]any{
			"category": "", "subject": "Sync stuck", "details": "It broke"}},
		{"empty subject", map[string]any{
			"category": "bug", "subject": "   ", "details": "It broke"}},
		{"empty details", map[string]any{
			"category": "bug", "subject": "Sync stuck", "details": ""}},
	} {
		code, body := doJSON(t, h, http.MethodPost, "/v1/issue-reports", tc.payload, senderHeaders())
		if code != http.StatusBadRequest {
			t.Fatalf("%s = %d %v", tc.name, code, body)
		}
	}
}

// The account area: who is signed in.
func TestIntegration_MyProfile(t *testing.T) {
	h := newTestRouter()
	code, body := doJSON(t, h, http.MethodGet, "/v1/my/profile", nil, senderHeaders())
	if code != http.StatusOK {
		t.Fatalf("my profile = %d %v", code, body)
	}
	if got, _ := body["name"].(string); got != "Grace Wanjiru" {
		t.Fatalf("name = %v", body["name"])
	}
	if got, _ := body["phone"].(string); got != "+254700000004" {
		t.Fatalf("phone = %v", body["phone"])
	}
	if got, _ := body["role"].(string); got != "sender" {
		t.Fatalf("role = %v", body["role"])
	}
	if got, _ := body["user_id"].(float64); int64(got) != 3 {
		t.Fatalf("user_id = %v", body["user_id"])
	}
	if got, _ := body["sacco_id"].(float64); int64(got) != 1 {
		t.Fatalf("sacco_id = %v", body["sacco_id"])
	}
}
