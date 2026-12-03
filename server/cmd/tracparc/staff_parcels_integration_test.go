//go:build integration

// Staff parcel scope: the depot works the counter, the crew works only the truck
// the roster puts them on — never the depot queue or another vehicle's load.
package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"tracparc/server/internal/custody"
)

func registerStaffParcel(t *testing.T, h http.Handler, headers map[string]string) (string, int64) {
	t.Helper()
	code, body := doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
		"route_id":        1,
		"sender_name":     "Grace Wanjiru",
		"sender_phone":    "+254700000004",
		"recipient_name":  "Crew Scope Recipient",
		"recipient_phone": "+254700000098",
	}, headers)
	if code != http.StatusCreated {
		t.Fatalf("register = %d %v", code, body)
	}
	parcelCode, _ := body["code"].(string)
	rawID, _ := body["id"].(float64)
	if parcelCode == "" || int64(rawID) == 0 {
		t.Fatalf("register body = %v", body)
	}
	return parcelCode, int64(rawID)
}

// The payload travels as a JSON string (custody.Event.Payload), the shape the
// client outbox sends.
func custodyEvent(t *testing.T, h http.Handler, headers map[string]string, parcelID int64, eventType string, payload map[string]any) map[string]any {
	t.Helper()
	rawPayload, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	code, body := doJSON(t, h, http.MethodPost, "/v1/events", map[string]any{
		"events": []any{map[string]any{
			"event_uuid":  newUUID(),
			"parcel_id":   parcelID,
			"event_type":  eventType,
			"captured_at": "2026-11-30T08:00:00Z",
			"payload":     string(rawPayload),
		}},
	}, headers)
	if code != http.StatusOK {
		t.Fatalf("event %s = %d %v", eventType, code, body)
	}
	results, _ := body["results"].([]any)
	if len(results) == 0 {
		t.Fatalf("event %s body = %v", eventType, body)
	}
	result, _ := results[0].(map[string]any)
	return result
}

// counterWork walks the depot counter and hands the parcel to a vehicle — the
// hand-over is what puts it in a crew member's scope.
func counterWork(t *testing.T, h http.Handler, parcelID int64, vehicleID int64) {
	t.Helper()
	steps := []struct {
		eventType string
		payload   map[string]any
	}{
		{custody.PriceConfirmed, map[string]any{"size_class": "small", "charge": 450}},
		{custody.PaymentConfirmed, map[string]any{}},
		{custody.IDIssued, map[string]any{}},
		{custody.Dispatched, map[string]any{"vehicle_id": vehicleID, "depot": "Nairobi"}},
	}
	for _, step := range steps {
		result := custodyEvent(t, h, depotHeaders(), parcelID, step.eventType, step.payload)
		if result["accepted"] != true {
			t.Fatalf("depot %s = %v", step.eventType, result)
		}
	}
}

// assignCrewToVehicle is the depot's move (D12); it scopes what the crew
// member may touch.
func assignCrewToVehicle(t *testing.T, h http.Handler, userID, vehicleID int64) {
	t.Helper()
	code, body := doJSON(t, h, http.MethodPost, "/v1/crew-assignments", map[string]any{
		"user_id":    userID,
		"vehicle_id": vehicleID,
	}, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("assign crew = %d %v", code, body)
	}
}

func parcelListed(t *testing.T, body map[string]any, parcelID int64) bool {
	t.Helper()
	list, _ := body["parcels"].([]any)
	for _, item := range list {
		row, _ := item.(map[string]any)
		if row == nil {
			continue
		}
		if got, _ := row["id"].(float64); int64(got) == parcelID {
			return true
		}
	}
	return false
}

func TestIntegration_CrewVehicleScope(t *testing.T) {
	h := newTestRouter()
	_, parcelID := registerStaffParcel(t, h, depotHeaders())

	code, body := doJSON(t, h, http.MethodGet, "/v1/depot/parcels", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("depot parcels = %d %v", code, body)
	}
	if !parcelListed(t, body, parcelID) {
		t.Fatalf("depot queue missing the parcel: %v", body)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/vehicle/parcels", nil, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("vehicle parcels = %d %v", code, body)
	}
	if parcelListed(t, body, parcelID) {
		t.Fatalf("crew sees a parcel still standing at the depot: %v", body)
	}

	result := custodyEvent(t, h, crewHeaders(), parcelID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] == true {
		t.Fatalf("crew recorded a parcel that was never handed over: %v", result)
	}
	if msg, _ := result["error"].(string); !strings.Contains(msg, "vehicle") {
		t.Fatalf("unexpected rejection: %v", result)
	}

	// The roster, not the day's work, says which truck the member drives (D12).
	assignCrewToVehicle(t, h, 2, 1)
	counterWork(t, h, parcelID, 1)

	result = custodyEvent(t, h, crewHeaders(), parcelID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] != true {
		t.Fatalf("crew transit = %v", result)
	}

	code, body = doJSON(t, h, http.MethodGet, "/v1/vehicle/parcels", nil, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("vehicle parcels = %d %v", code, body)
	}
	if !parcelListed(t, body, parcelID) {
		t.Fatalf("vehicle list missing the parcel: %v", body)
	}
	if got, _ := body["vehicle_id"].(float64); int64(got) != 1 {
		t.Fatalf("vehicle_id = %v", body["vehicle_id"])
	}

	// Another vehicle's parcel is neither to see nor to touch.
	_, otherID := registerStaffParcel(t, h, depotHeaders())
	counterWork(t, h, otherID, 2)
	result = custodyEvent(t, h, crewHeaders(), otherID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] == true {
		t.Fatalf("crew touched another vehicle's load: %v", result)
	}
	code, body = doJSON(t, h, http.MethodGet, "/v1/vehicle/parcels", nil, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("vehicle parcels = %d %v", code, body)
	}
	if parcelListed(t, body, otherID) {
		t.Fatalf("vehicle list leaked another vehicle's parcel: %v", body)
	}

	// Arrival hands the parcel back to the depot queue.
	result = custodyEvent(t, h, crewHeaders(), parcelID, custody.Arrived, map[string]any{"depot": "Nakuru"})
	if result["accepted"] != true {
		t.Fatalf("crew arrival = %v", result)
	}
	code, body = doJSON(t, h, http.MethodGet, "/v1/depot/parcels", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("depot parcels = %d %v", code, body)
	}
	if !parcelListed(t, body, parcelID) {
		t.Fatalf("depot queue missing the arrived parcel: %v", body)
	}
}

func TestIntegration_StaffParcelRoleGates(t *testing.T) {
	h := newTestRouter()

	code, body := doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
		"route_id":        1,
		"sender_name":     "Grace Wanjiru",
		"sender_phone":    "+254700000004",
		"recipient_name":  "Crew Scope Recipient",
		"recipient_phone": "+254700000098",
	}, crewHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("crew registered a parcel = %d %v", code, body)
	}

	for _, tc := range []struct {
		name    string
		path    string
		headers map[string]string
	}{
		{"crew reads depot list", "/v1/depot/parcels", crewHeaders()},
		{"depot reads vehicle list", "/v1/vehicle/parcels", depotHeaders()},
		{"sender reads depot list", "/v1/depot/parcels", customerHeaders()},
		{"sender reads vehicle list", "/v1/vehicle/parcels", customerHeaders()},
	} {
		code, body := doJSON(t, h, http.MethodGet, tc.path, nil, tc.headers)
		if code != http.StatusForbidden {
			t.Fatalf("%s = %d %v", tc.name, code, body)
		}
	}

	// /v1/my/parcels must not be a back door around the vehicle scope.
	_, parcelID := registerStaffParcel(t, h, depotHeaders())
	code, body = doJSON(t, h, http.MethodGet, "/v1/my/parcels", nil, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("crew my parcels = %d %v", code, body)
	}
	if parcelListed(t, body, parcelID) {
		t.Fatalf("crew list leaked the whole SACCO: %v", body)
	}
	code, body = doJSON(t, h, http.MethodGet, "/v1/my/parcels", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("depot my parcels = %d %v", code, body)
	}
	if !parcelListed(t, body, parcelID) {
		t.Fatalf("depot lost the parcel they registered: %v", body)
	}
}
