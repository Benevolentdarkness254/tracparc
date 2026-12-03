//go:build integration

// Crew roster, dispatch validation and vehicle manifest (ANCHOR §8, D12).
//
// The depot assigns a crew member to a vehicle; that assignment is the whole
// of a crew member's authority over parcels. The dispatch — the hand-over —
// belongs to the depot counter and must name a vehicle that exists and a
// depot that is on the network. The manifest is what is already on the
// truck.
package main

import (
	"net/http"
	"strings"
	"testing"

	"tracparc/server/internal/custody"
)

// crewRosterRow finds one crew member in a roster response.
func crewRosterRow(t *testing.T, body map[string]any, userID int64) map[string]any {
	t.Helper()
	assignments, _ := body["assignments"].([]any)
	for _, item := range assignments {
		row, _ := item.(map[string]any)
		if row == nil {
			continue
		}
		if got, _ := row["user_id"].(float64); int64(got) == userID {
			return row
		}
	}
	return nil
}

func TestIntegration_CrewRosterScopesTheTruck(t *testing.T) {
	h := newTestRouter()

	// Start from a known state: the crew member is on no truck. (The suite
	// shares one database, so another test may have put them on one.)
	code, body := doJSON(t, h, http.MethodPost, "/v1/crew-assignments", map[string]any{
		"user_id": 2, "vehicle_id": nil,
	}, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("unassign = %d %v", code, body)
	}

	// The roster lists every crew member, assigned or not.
	code, body = doJSON(t, h, http.MethodGet, "/v1/crew-assignments", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("crew roster = %d %v", code, body)
	}
	row := crewRosterRow(t, body, 2)
	if row == nil {
		t.Fatalf("roster missing the crew member: %v", body)
	}
	if row["vehicle_id"] != nil {
		t.Fatalf("crew member starts with a vehicle: %v", row)
	}

	// A crew member with no truck has no load: they cannot work a parcel,
	// even one the depot has already dispatched onto a truck.
	_, parcelID := registerStaffParcel(t, h, depotHeaders())
	counterWork(t, h, parcelID, 1)
	result := custodyEvent(t, h, crewHeaders(), parcelID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] == true {
		t.Fatalf("crew worked a parcel with no truck of their own: %v", result)
	}
	if msg, _ := result["error"].(string); !strings.Contains(msg, "no vehicle") {
		t.Fatalf("unexpected rejection: %v", result)
	}

	// The depot puts them on the truck — now the same parcel is theirs.
	assignCrewToVehicle(t, h, 2, 1)
	result = custodyEvent(t, h, crewHeaders(), parcelID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] != true {
		t.Fatalf("crew transit = %v", result)
	}

	// The roster reflects the assignment, with the plate the depot sees.
	code, body = doJSON(t, h, http.MethodGet, "/v1/crew-assignments", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("crew roster = %d %v", code, body)
	}
	row = crewRosterRow(t, body, 2)
	if row == nil {
		t.Fatalf("roster missing the crew member: %v", body)
	}
	if got, _ := row["vehicle_id"].(float64); int64(got) != 1 {
		t.Fatalf("vehicle_id = %v", row["vehicle_id"])
	}
	if plate, _ := row["plate"].(string); plate != "KDA 123A" {
		t.Fatalf("plate = %v", row["plate"])
	}

	// The other truck's load is not theirs.
	_, otherID := registerStaffParcel(t, h, depotHeaders())
	counterWork(t, h, otherID, 2)
	result = custodyEvent(t, h, crewHeaders(), otherID, custody.InTransit, map[string]any{"depot": "Nakuru"})
	if result["accepted"] == true {
		t.Fatalf("crew touched another vehicle's load: %v", result)
	}

	// Taking them off the truck ends their authority and empties their list.
	code, body = doJSON(t, h, http.MethodPost, "/v1/crew-assignments", map[string]any{
		"user_id": 2, "vehicle_id": nil,
	}, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("unassign = %d %v", code, body)
	}
	code, body = doJSON(t, h, http.MethodGet, "/v1/vehicle/parcels", nil, crewHeaders())
	if code != http.StatusOK {
		t.Fatalf("vehicle parcels = %d %v", code, body)
	}
	if parcelListed(t, body, parcelID) {
		t.Fatalf("crew still sees the load after being unassigned: %v", body)
	}

	// The roster is depot business: neither a crew member nor a customer may
	// read it or write it.
	for _, tc := range []struct {
		name    string
		method  string
		path    string
		payload any
		headers map[string]string
	}{
		{"crew reads roster", http.MethodGet, "/v1/crew-assignments", nil, crewHeaders()},
		{"crew assigns", http.MethodPost, "/v1/crew-assignments", map[string]any{"user_id": 2, "vehicle_id": 1}, crewHeaders()},
		{"sender reads roster", http.MethodGet, "/v1/crew-assignments", nil, customerHeaders()},
		{"sender assigns", http.MethodPost, "/v1/crew-assignments", map[string]any{"user_id": 2, "vehicle_id": 1}, customerHeaders()},
	} {
		code, body := doJSON(t, h, tc.method, tc.path, tc.payload, tc.headers)
		if code != http.StatusForbidden {
			t.Fatalf("%s = %d %v", tc.name, code, body)
		}
	}

	// A roster entry must name a crew member and a real vehicle.
	for _, tc := range []struct {
		name    string
		payload map[string]any
	}{
		{"not a crew member", map[string]any{"user_id": 1, "vehicle_id": 1}},
		{"unknown user", map[string]any{"user_id": 999, "vehicle_id": 1}},
		{"unknown vehicle", map[string]any{"user_id": 2, "vehicle_id": 999}},
	} {
		code, body := doJSON(t, h, http.MethodPost, "/v1/crew-assignments", tc.payload, depotHeaders())
		if code != http.StatusBadRequest {
			t.Fatalf("%s = %d %v", tc.name, code, body)
		}
	}
}

func TestIntegration_DispatchValidation(t *testing.T) {
	h := newTestRouter()
	_, parcelID := registerStaffParcel(t, h, depotHeaders())
	for _, step := range []struct {
		eventType string
		payload   map[string]any
	}{
		{custody.PriceConfirmed, map[string]any{"size_class": "small", "charge": 450}},
		{custody.PaymentConfirmed, map[string]any{}},
		{custody.IDIssued, map[string]any{}},
	} {
		result := custodyEvent(t, h, depotHeaders(), parcelID, step.eventType, step.payload)
		if result["accepted"] != true {
			t.Fatalf("depot %s = %v", step.eventType, result)
		}
	}

	// The hand-over belongs to the counter: a crew member never dispatches.
	result := custodyEvent(t, h, crewHeaders(), parcelID, custody.Dispatched, map[string]any{
		"vehicle_id": 1, "depot": "Nairobi",
	})
	if result["accepted"] == true {
		t.Fatalf("crew dispatched a parcel: %v", result)
	}
	if msg, _ := result["error"].(string); !strings.Contains(msg, "may not record") {
		t.Fatalf("unexpected rejection: %v", result)
	}

	// A vehicle that does not exist would put the parcel on a ghost truck
	// that no crew member can ever touch.
	result = custodyEvent(t, h, depotHeaders(), parcelID, custody.Dispatched, map[string]any{
		"vehicle_id": 999, "depot": "Nairobi",
	})
	if result["accepted"] == true {
		t.Fatalf("dispatch onto an unknown vehicle: %v", result)
	}
	if msg, _ := result["error"].(string); !strings.Contains(msg, "vehicle") {
		t.Fatalf("unexpected rejection: %v", result)
	}

	// An invented depot is a place the parcel can never arrive at.
	result = custodyEvent(t, h, depotHeaders(), parcelID, custody.Dispatched, map[string]any{
		"vehicle_id": 1, "depot": "Atlantis",
	})
	if result["accepted"] == true {
		t.Fatalf("dispatch from an unknown depot: %v", result)
	}
	if msg, _ := result["error"].(string); !strings.Contains(msg, "depot") {
		t.Fatalf("unexpected rejection: %v", result)
	}

	// The real hand-over goes through.
	result = custodyEvent(t, h, depotHeaders(), parcelID, custody.Dispatched, map[string]any{
		"vehicle_id": 1, "depot": "Nairobi",
	})
	if result["accepted"] != true {
		t.Fatalf("dispatch = %v", result)
	}
}

func TestIntegration_ArrivalValidation(t *testing.T) {
	h := newTestRouter()
	_, parcelID := registerStaffParcel(t, h, depotHeaders())
	counterWork(t, h, parcelID, 1)
	assignCrewToVehicle(t, h, 2, 1)

	// The crew hands the parcel in at a real depot.
	result := custodyEvent(t, h, crewHeaders(), parcelID, custody.Arrived, map[string]any{"depot": "Atlantis"})
	if result["accepted"] == true {
		t.Fatalf("arrival at an unknown depot: %v", result)
	}
	if msg, _ := result["error"].(string); !strings.Contains(msg, "depot") {
		t.Fatalf("unexpected rejection: %v", result)
	}

	result = custodyEvent(t, h, crewHeaders(), parcelID, custody.Arrived, map[string]any{"depot": "Nakuru"})
	if result["accepted"] != true {
		t.Fatalf("crew arrival = %v", result)
	}
}

func TestIntegration_VehicleManifest(t *testing.T) {
	h := newTestRouter()
	parcelCode, parcelID := registerStaffParcel(t, h, depotHeaders())
	counterWork(t, h, parcelID, 1)

	// The depot reads what is on the truck before loading more onto it.
	code, body := doJSON(t, h, http.MethodGet, "/v1/vehicles/1/manifest", nil, depotHeaders())
	if code != http.StatusOK {
		t.Fatalf("manifest = %d %v", code, body)
	}
	parcels, _ := body["parcels"].([]any)
	found := false
	for _, item := range parcels {
		row, _ := item.(map[string]any)
		if row == nil {
			continue
		}
		if got, _ := row["code"].(string); got == parcelCode {
			found = true
		}
	}
	if !found {
		t.Fatalf("manifest missing the dispatched parcel: %v", body)
	}

	// A crew member has no business reading the depot's manifest.
	code, body = doJSON(t, h, http.MethodGet, "/v1/vehicles/1/manifest", nil, crewHeaders())
	if code != http.StatusForbidden {
		t.Fatalf("crew read the manifest = %d %v", code, body)
	}
}
