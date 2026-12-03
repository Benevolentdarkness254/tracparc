//go:build integration

// A customer is often BOTH sides of the courier: they send a parcel to
// someone and receive another from someone else. The customer list must
// therefore show both groups, say which side the caller is on, and let them
// open and track either one — the ownership door matches sender OR
// recipient, so the same person is "mine" in both directions.
package main

import (
	"net/http"
	"testing"
)

// customerParcel registers a parcel with the given parties and returns its code.
func customerParcel(t *testing.T, h http.Handler, senderName, senderPhone, recipientName, recipientPhone string) string {
	t.Helper()
	code, body := doJSON(t, h, http.MethodPost, "/v1/parcels", map[string]any{
		"route_id":        1,
		"sender_name":     senderName,
		"sender_phone":    senderPhone,
		"recipient_name":  recipientName,
		"recipient_phone": recipientPhone,
	}, customerHeaders())
	if code != http.StatusCreated {
		t.Fatalf("register = %d %v", code, body)
	}
	parcelCode, _ := body["code"].(string)
	if parcelCode == "" {
		t.Fatalf("register body = %v", body)
	}
	return parcelCode
}

// parcelRow finds one row of a /v1/my/parcels listing by parcel code.
func parcelRow(t *testing.T, body map[string]any, code string) map[string]any {
	t.Helper()
	parcels, _ := body["parcels"].([]any)
	for _, raw := range parcels {
		row, _ := raw.(map[string]any)
		if row["code"] == code {
			return row
		}
	}
	t.Fatalf("parcel %s not in listing %v", code, body)
	return nil
}

func TestIntegration_CustomerIsSenderAndRecipient(t *testing.T) {
	h := newTestRouter()

	// The caller (Grace, the seeded sender) sends one parcel...
	sent := customerParcel(t, h, "Grace Wanjiru", "+254700000004", "Njeri Mwangi", "+254700000099")
	// ...and receives another one from somebody else.
	received := customerParcel(t, h, "Otieno Brian", "+254700000098", "Grace Wanjiru", "+254700000004")
	// A parcel she has nothing to do with.
	stranger := customerParcel(t, h, "Otieno Brian", "+254700000098", "Wanjiku Mary", "+254700000097")

	code, body := doJSON(t, h, http.MethodGet, "/v1/my/parcels", nil, customerHeaders())
	if code != http.StatusOK {
		t.Fatalf("my parcels = %d %v", code, body)
	}

	sentRow := parcelRow(t, body, sent)
	if sentRow["my_role"] != "sender" {
		t.Errorf("sent parcel my_role = %v, want sender", sentRow["my_role"])
	}
	if sentRow["other_name"] != "Njeri Mwangi" {
		t.Errorf("sent parcel other_name = %v, want Njeri Mwangi", sentRow["other_name"])
	}
	if sentRow["origin"] != "Nairobi" || sentRow["destination"] != "Kisumu" {
		t.Errorf("sent parcel route = %v -> %v, want Nairobi -> Kisumu", sentRow["origin"], sentRow["destination"])
	}

	receivedRow := parcelRow(t, body, received)
	if receivedRow["my_role"] != "recipient" {
		t.Errorf("received parcel my_role = %v, want recipient", receivedRow["my_role"])
	}
	if receivedRow["other_name"] != "Otieno Brian" {
		t.Errorf("received parcel other_name = %v, want Otieno Brian", receivedRow["other_name"])
	}

	// The parcel she is neither sender nor recipient of stays out of the list.
	parcels, _ := body["parcels"].([]any)
	for _, raw := range parcels {
		row, _ := raw.(map[string]any)
		if row["code"] == stranger {
			t.Errorf("stranger parcel %s must not be listed", stranger)
		}
	}
}

// The one-parcel door is the customer's tracking door: it must answer for a
// parcel the caller SENT and for one sent TO them — and refuse a third
// party's parcel (404, never 403, so existence is not leaked).
func TestIntegration_CustomerOwnershipDoorCoversBothDirections(t *testing.T) {
	h := newTestRouter()

	sent := customerParcel(t, h, "Grace Wanjiru", "+254700000004", "Njeri Mwangi", "+254700000099")
	received := customerParcel(t, h, "Otieno Brian", "+254700000098", "Grace Wanjiru", "+254700000004")
	stranger := customerParcel(t, h, "Otieno Brian", "+254700000098", "Wanjiku Mary", "+254700000097")

	for _, parcelCode := range []string{sent, received} {
		code, body := doJSON(t, h, http.MethodGet, "/v1/my/parcels/"+parcelCode, nil, customerHeaders())
		if code != http.StatusOK {
			t.Fatalf("my parcel %s = %d %v", parcelCode, code, body)
		}
		if body["code"] != parcelCode {
			t.Errorf("my parcel %s body = %v", parcelCode, body)
		}
	}

	code, body := doJSON(t, h, http.MethodGet, "/v1/my/parcels/"+stranger, nil, customerHeaders())
	if code != http.StatusNotFound {
		t.Fatalf("stranger parcel = %d %v, want 404", code, body)
	}
}
