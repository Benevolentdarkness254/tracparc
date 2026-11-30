package auth

import (
	"strings"
	"testing"
	"time"
)

func TestNewCodeShape(t *testing.T) {
	plain, hash := NewCode()
	if len(plain) != 6 || strings.Trim(plain, "0123456789") != "" {
		t.Fatalf("code %q is not 6 digits", plain)
	}
	if hash == plain || len(hash) != 64 {
		t.Fatalf("hash must be SHA-256 hex, got %q", hash)
	}
	if Hash(plain) != hash {
		t.Fatal("Hash is not deterministic")
	}
}

func TestAccessRoundTrip(t *testing.T) {
	t.Setenv("TRACPARC_JWT_SECRET", "test-secret")

	tok, err := IssueAccess(7, 3, "depot_handler")
	if err != nil {
		t.Fatal(err)
	}
	uid, sid, role, suv, err := ParseAccess(tok)
	if err != nil {
		t.Fatal(err)
	}
	if uid != 7 || sid != 3 || role != "depot_handler" {
		t.Fatalf("got %d/%d/%q", uid, sid, role)
	}
	if !suv.IsZero() {
		t.Fatal("password token must not carry suv")
	}
}

func TestAccessSURoundTrip(t *testing.T) {
	t.Setenv("TRACPARC_JWT_SECRET", "test-secret")

	suv := time.Now()
	tok, err := IssueAccessSU(7, 3, "depot_handler", suv)
	if err != nil {
		t.Fatal(err)
	}
	uid, sid, role, gotSuv, err := ParseAccess(tok)
	if err != nil {
		t.Fatal(err)
	}
	if uid != 7 || sid != 3 || role != "depot_handler" {
		t.Fatalf("got %d/%d/%q", uid, sid, role)
	}
	if gotSuv.Unix() != suv.Unix() {
		t.Fatalf("suv round trip: got %v want %v", gotSuv, suv)
	}
}

func TestParseRejectsGarbage(t *testing.T) {
	t.Setenv("TRACPARC_JWT_SECRET", "test-secret")
	if _, _, _, _, err := ParseAccess("not-a-token"); err == nil {
		t.Fatal("garbage token accepted")
	}
	// A token signed with another key must not verify.
	tok, _ := IssueAccess(1, 1, "sender")
	t.Setenv("TRACPARC_JWT_SECRET", "other-secret")
	if _, _, _, _, err := ParseAccess(tok); err == nil {
		t.Fatal("wrong-key token accepted")
	}
}

func TestRefreshTTL(t *testing.T) {
	if AccessTTL >= RefreshTTL || CodeTTL > 10*time.Minute {
		t.Fatal("token lifetimes out of order")
	}
}
