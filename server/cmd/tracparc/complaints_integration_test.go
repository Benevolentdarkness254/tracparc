//go:build integration

// Complaint workflow: customer raises, ops manager delegates, handler responds,
// ticket closes. A ticket nobody may see is 404, never 403 (which leaks existence).
package main

import (
	"fmt"
	"net/http"
	"testing"
)

func depotHeaders() map[string]string {
	return map[string]string{"X-User-Id": "4", "X-Sacco-Id": "1", "X-Role": "depot_handler"}
}

// Ownership, not role, is the raise gate.
func complaintParcel(t *testing.T, h http.Handler) string {
	t.Helper()
	code, body := doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
		"route_id":        1,
		"sender_name":     "Grace Wanjiru",
		"sender_phone":    "+254700000004",
		"recipient_name":  "Complaint Recipient",
		"recipient_phone": "+254700000099",
	}, opsHeaders())
	if code != http.StatusCreated {
		t.Fatalf("register = %d %v", code, body)
	}
	parcelCode, _ := body["code"].(string)
	if parcelCode == "" {
		t.Fatalf("register body = %v", body)
	}
	return parcelCode
}

func complaintIn(t *testing.T, body map[string]any, id int64) map[string]any {
	t.Helper()
	list, _ := body["complaints"].([]any)
	for _, item := range list {
		row, _ := item.(map[string]any)
		if row == nil {
			continue
		}
		if got, _ := row["id"].(float64); int64(got) == id {
			return row
		}
	}
	t.Fatalf("complaint %d missing from queue %v", id, body)
	return nil
}

func TestIntegration_ComplaintQueueDelegation(t *testing.T) {
	h := newTestRouter()
	parcelCode := complaintParcel(t, h)

	code, body := doJSON(t, h, http.MethodPost, "/v1/complaints", map[string]any{
		"parcel_code": parcelCode,
		"issue_type":  "delayed",
		"description": "Parcel is late",
	}, customerHeaders())
	if code != http.StatusCreated {
		t.Fatalf("raise complaint = %d %v", code, body)
	}
	rawID, _ := body["id"].(float64)
	ticketID := int64(rawID)
	ticketNo, _ := body["ticket"].(string)
	if ticketID == 0 || ticketNo == "" {
		t.Fatalf("raise body = %v", body)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/my/complaints", nil, customerHeaders())
	if code != http.StatusOK {
		t.Fatalf("my complaints = %d %v", code, body)
	}
	code, _ = doJSON(t, h, http.MethodGet, "/v1/complaints", nil, customerHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("queue by sender = %d", code)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/complaints", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("queue by ops = %d %v", code, body)
	}
	row := complaintIn(t, body, ticketID)
	if row["ticket"] != ticketNo || row["status"] != "open" {
		t.Fatalf("queue row = %v", row)
	}
	if row["raised_by_name"] != "Grace Wanjiru" {
		t.Fatalf("queue row lost the raiser: %v", row)
	}
	// The depot handler needs the raiser's contact to resolve the ticket.
	if row["raised_by_phone"] != "+254700000004" {
		t.Fatalf("queue row lost the raiser's phone: %v", row)
	}

	code, body = doJSON(t, h, http.MethodGet, fmt.Sprintf("/v1/complaints/%d", ticketID), nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("staff ticket read = %d %v", code, body)
	}
	detail, _ := body["complaint"].(map[string]any)
	if detail == nil || detail["ticket"] != ticketNo {
		t.Fatalf("staff ticket body = %v", body)
	}
	if detail["raised_by_name"] != "Grace Wanjiru" {
		t.Fatalf("staff ticket lost the raiser: %v", detail)
	}
	if detail["raised_by_phone"] != "+254700000004" {
		t.Fatalf("staff ticket lost the raiser's phone: %v", detail)
	}

	code, _ = doJSON(t, h, http.MethodGet, fmt.Sprintf("/v1/complaints/%d", ticketID), nil, customerHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("staff ticket read by sender = %d", code)
	}
	code, _ = doJSON(t, h, http.MethodGet, fmt.Sprintf("/v1/complaints/%d", ticketID), nil, depotHeaders())
	if code != http.StatusNotFound {
		t.Fatalf("staff ticket read by unassigned depot = %d", code)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/complaints", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("queue by depot = %d %v", code, body)
	}
	for _, item := range body["complaints"].([]any) {
		row, _ := item.(map[string]any)
		if id, _ := row["id"].(float64); int64(id) == ticketID {
			t.Fatalf("depot queue carries an undelegated ticket: %v", row)
		}
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/complaints/assignees", nil, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("assignees = %d %v", code, body)
	}
	assignees, _ := body["assignees"].([]any)
	found := false
	for _, item := range assignees {
		a, _ := item.(map[string]any)
		if id, _ := a["id"].(float64); int64(id) == 4 && a["name"] == "Faith Achieng" {
			found = true
		}
	}
	if !found {
		t.Fatalf("assignee list missing the depot handler: %v", body)
	}
	// Only the ops manager may assign, so only they may list assignees.
	code, _ = doJSON(t, h, http.MethodGet, "/v1/complaints/assignees", nil, depotHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("assignees by depot = %d", code)
	}

	code, body = doJSON(t, h, http.MethodPatch, fmt.Sprintf("/v1/complaints/%d", ticketID),
		map[string]any{"action": "assign", "assigned_to": 4}, opsHeaders())
	if code != http.StatusOK || body["status"] != "assigned" {
		t.Fatalf("assign = %d %v", code, body)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/complaints", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("queue by depot after assign = %d %v", code, body)
	}
	row = complaintIn(t, body, ticketID)
	if row["status"] != "assigned" || row["assigned_to_name"] != "Faith Achieng" {
		t.Fatalf("depot queue row = %v", row)
	}
	if row["raised_by_phone"] != "+254700000004" {
		t.Fatalf("depot queue row lost the raiser's phone: %v", row)
	}
	code, body = doJSON(t, h, http.MethodGet, fmt.Sprintf("/v1/complaints/%d", ticketID), nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("ticket read by depot = %d %v", code, body)
	}

	code, body = doJSON(t, h, http.MethodPatch, fmt.Sprintf("/v1/complaints/%d", ticketID),
		map[string]any{"action": "respond", "response": "Delivered this morning"}, depotHeaders())
	if code != http.StatusOK || body["status"] != "responded" {
		t.Fatalf("respond = %d %v", code, body)
	}
	code, body = doJSON(t, h, http.MethodPatch, fmt.Sprintf("/v1/complaints/%d", ticketID),
		map[string]any{"action": "close", "resolution": "Parcel redelivered to the recipient"}, opsHeaders())
	if code != http.StatusOK || body["status"] != "closed" {
		t.Fatalf("close = %d %v", code, body)
	}

	code, body = doJSON(t, h, http.MethodGet, fmt.Sprintf("/v1/my/complaints/%d", ticketID), nil, customerHeaders())
	if code != http.StatusOK {
		t.Fatalf("my ticket read = %d %v", code, body)
	}
	mine, _ := body["complaint"].(map[string]any)
	if mine["status"] != "closed" || mine["response"] != "Delivered this morning" ||
		mine["resolution"] != "Parcel redelivered to the recipient" {
		t.Fatalf("my ticket body = %v", body)
	}
	// The customer projection carries no staff contact fields.
	if _, ok := mine["raised_by_phone"]; ok {
		t.Fatalf("customer ticket leaked the staff phone field: %v", mine)
	}
}

func TestIntegration_ComplaintActionGates(t *testing.T) {
	h := newTestRouter()
	parcelCode := complaintParcel(t, h)

	code, body := doJSON(t, h, http.MethodPost, "/v1/complaints", map[string]any{
		"parcel_code": parcelCode,
		"issue_type":  "damaged",
		"description": "Box crushed",
	}, customerHeaders())
	if code != http.StatusCreated {
		t.Fatalf("raise complaint = %d %v", code, body)
	}
	rawID, _ := body["id"].(float64)
	ticketID := int64(rawID)
	path := fmt.Sprintf("/v1/complaints/%d", ticketID)

	// Every action needs its payload.
	code, _ = doJSON(t, h, http.MethodPatch, path, map[string]any{"action": "assign"}, opsHeaders())
	if code != http.StatusBadRequest {
		t.Fatalf("assign without assignee = %d", code)
	}
	code, _ = doJSON(t, h, http.MethodPatch, path, map[string]any{"action": "respond"}, opsHeaders())
	if code != http.StatusBadRequest {
		t.Fatalf("respond without text = %d", code)
	}
	code, _ = doJSON(t, h, http.MethodPatch, path, map[string]any{"action": "close"}, opsHeaders())
	if code != http.StatusBadRequest {
		t.Fatalf("close without resolution = %d", code)
	}

	// Forward-only: an open ticket cannot be responded to.
	code, _ = doJSON(t, h, http.MethodPatch, path,
		map[string]any{"action": "respond", "response": "too early"}, opsHeaders())
	if code != http.StatusBadRequest {
		t.Fatalf("respond on open ticket = %d", code)
	}

	code, _ = doJSON(t, h, http.MethodPatch, path,
		map[string]any{"action": "assign", "assigned_to": 4}, depotHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("assign by depot = %d", code)
	}

	// The server accepts any SACCO user as assignee (existence only), so assign to
	// a crew member to prove a depot handler cannot work a ticket that is not theirs.
	code, _ = doJSON(t, h, http.MethodPatch, path,
		map[string]any{"action": "assign", "assigned_to": 2}, opsHeaders())
	if code != http.StatusOK {
		t.Fatalf("assign to crew = %d", code)
	}
	code, _ = doJSON(t, h, http.MethodPatch, path,
		map[string]any{"action": "respond", "response": "not mine"}, depotHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("respond by unassigned depot = %d", code)
	}
}
