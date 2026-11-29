package notify

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestTwilioSendSuccess(t *testing.T) {
	var gotAuthUser, gotAuthPass, gotPath, gotFrom, gotTo, gotBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuthUser, gotAuthPass, _ = r.BasicAuth()
		gotPath = r.URL.Path
		_ = r.ParseForm()
		gotFrom = r.FormValue("From")
		gotTo = r.FormValue("To")
		gotBody = r.FormValue("Body")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"sid":"SM123"}`))
	}))
	defer srv.Close()

	tw := &Twilio{
		AccountSID: "AC123",
		AuthToken:  "secret-tok",
		From:       "+15551234567",
		BaseURL:    srv.URL,
		HTTP:       srv.Client(),
	}
	if err := tw.Send(context.Background(), "sms", "+254700000001", "hello"); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if gotAuthUser != "AC123" || gotAuthPass != "secret-tok" {
		t.Errorf("basic auth = %q/%q, want AC123/secret-tok", gotAuthUser, gotAuthPass)
	}
	if gotPath != "/2010-04-01/Accounts/AC123/Messages.json" {
		t.Errorf("path = %q", gotPath)
	}
	if gotFrom != "+15551234567" || gotTo != "+254700000001" || gotBody != "hello" {
		t.Errorf("form = from=%q to=%q body=%q", gotFrom, gotTo, gotBody)
	}
}

func TestTwilioSendError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"message":"unverified number"}`))
	}))
	defer srv.Close()

	tw := &Twilio{
		AccountSID: "AC123",
		AuthToken:  "secret-tok",
		From:       "+15551234567",
		BaseURL:    srv.URL,
		HTTP:       srv.Client(),
	}
	err := tw.Send(context.Background(), "sms", "+254700000001", "hello")
	if err == nil || !strings.Contains(err.Error(), "400") {
		t.Fatalf("expected 400 error, got %v", err)
	}
}

func TestTwilioNonSMSDelegatesToLog(t *testing.T) {
	tw := &Twilio{AccountSID: "AC123", AuthToken: "tok", From: "+15551234567", BaseURL: "http://127.0.0.1:1"}
	if err := tw.Send(context.Background(), "app", "+254700000001", "in-app alert"); err != nil {
		t.Fatalf("non-sms channel should delegate to LogSender, got %v", err)
	}
}

func TestTwilioFromEnvPartialReturnsNil(t *testing.T) {
	t.Setenv("TRACPARC_TWILIO_ACCOUNT_SID", "AC123")
	t.Setenv("TRACPARC_TWILIO_AUTH_TOKEN", "")
	t.Setenv("TRACPARC_TWILIO_FROM", "+15551234567")
	if got := TwilioFromEnv(); got != nil {
		t.Fatalf("expected nil on partial env, got %+v", got)
	}
}
