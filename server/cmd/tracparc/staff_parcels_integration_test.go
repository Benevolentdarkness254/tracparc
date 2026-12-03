//go:build integration

// Staff parcel scope integration tests (ANCHOR §8).
//
// A depot handler registers a parcel at the counter, confirms price, payment
// and ID, and hands it over to a vehicle. The crew member sees it on board
// and records transit and arrival. The crew member must NOT see the parcels
// still standing at the depot, must not be able to record custody on them,
// must not be able to touch another vehicle's load, and must not be able to
// create a parcel at all.
package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"tracparc/server/internal/custody"
)

// staffParcel registers a parcel and returns its code and numeric id.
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

// custodyEvent records one custody event and returns the per-event result.
func custodyEvent(t *testing.T, h http.Handler, headers map[string]string, parcelID int64, eventType string, payload map[string]any) map[string]any {
	t.Helper()
	// The event payload travels as a JSON STRING (custody.Event.Payload), the
	// same shape the client outbox sends.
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

// counterWork walks a parcel through the depot counter and hands it to a
// vehicle — the hand-over is what puts the parcel in a crew member's scope.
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

// assignCrewToVehicle puts a crew member on a truck. It is the depot's
// move (D12), and it is what scopes what that crew member may touch.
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

// parcelListed reports whether a parcel id appears in a staff list body.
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

	// The parcel waits in the depot queue...
	code, body := doJSON(t, h, http.MethodGet, "/v1/depot/parcels", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("depot parcels = %d %v", code, body)
	}
	if !parcelListed(t, body, parcelID) {
		t.Fatalf("depot queue missing the parcel: %v", body)
	}

	// ...and nothing is on board yet.
	code, body = doJSON(t, h, http.MethodGet, "/v1/vehicle/parcels", nil, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("vehicle parcels = %d %v", code, body)
	}
	if parcelListed(t, body, parcelID) {
		t.Fatalf("crew sees a parcel still standing at the depot: %v", body)
	}

	// A crew member may not move a parcel that was never handed over.
	result := custodyEvent(t, h, crewHeaders(), parcelID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] == true {
		t.Fatalf("crew recorded a parcel that was never handed over: %v", result)
	}
	if msg, _ := result["error"].(string); !strings.Contains(msg, "vehicle") {
		t.Fatalf("unexpected rejection: %v", result)
	}

	// The counter work, then the hand-over to vehicle 1. The crew member is
	// put on that truck first: the roster, not the day's work, says which
	// truck they drive (D12).
	assignCrewToVehicle(t, h, 2, 1)
	counterWork(t, h, parcelID, 1)

	// Now the crew takes custody: the hand-over happened, so it is theirs.
	result = custodyEvent(t, h, crewHeaders(), parcelID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] != true {
		t.Fatalf("crew transit = %v", result)
	}

	// It is on board, and the vehicle is reported.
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

	// A parcel on another vehicle is not theirs: neither to see nor to touch.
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

	// Arrival closes the crew's part and hands the parcel back to the depot.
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

	// A crew member may not create a parcel: only the depot and ops do.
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

	// The staff lists are role-scoped.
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

	// The customer list is not a back door around the vehicle scope: a crew
	// member does not get the whole SACCO's parcels.
	_, parcelID := registerStaffParcel(t, h, depotHeaders())
	code, body = doJSON(t, h, http.MethodGet, "/v1/my/parcels", nil, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("crew my parcels = %d %v", code, body)
	}
	if parcelListed(t, body, parcelID) {
		t.Fatalf("crew list leaked the whole SACCO: %v", body)
	}
	// The depot handler still sees the parcel they registered.
	code, body = doJSON(t, h, http.MethodGet, "/v1/my/parcels", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("depot my parcels = %d %v", code, body)
	}
	if !parcelListed(t, body, parcelID) {
		t.Fatalf("depot lost the parcel they registered: %v", body)
	}
}
