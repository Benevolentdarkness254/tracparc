package track

import (
	"testing"
	"time"
)

func TestMilestones(t *testing.T) {
	got := Milestones("Nairobi", "Kisumu", []string{"Nakuru", "Kericho"})
	want := []string{"Nairobi", "Nakuru", "Kericho", "Kisumu"}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %v, want %v", got, want)
		}
	}
}

func TestIndexOf(t *testing.T) {
	ladder := Milestones("Nairobi", "Kisumu", []string{"Nakuru", "Kericho"})
	if IndexOf(ladder, "Kericho") != 2 {
		t.Fatal("Kericho should be index 2")
	}
	if IndexOf(ladder, "Mombasa") != -1 || IndexOf(ladder, "") != -1 {
		t.Fatal("unknown or empty depot must be -1")
	}
}

// The manifest rule: parcel A's own handoff is Nakuru, but the vehicle
// handed parcel B over at Kericho — A is past Kericho too.
func TestLocateManifestAdvancesAboardParcels(t *testing.T) {
	ladder := Milestones("Nairobi", "Kisumu", []string{"Nakuru", "Kericho"})
	st := Locate(ladder, "Nakuru", "Kericho", 4, nil, time.Now())
	if st.Index != 2 || st.Label != "Kericho" {
		t.Fatalf("index %d label %q, want 2/Kericho", st.Index, st.Label)
	}
	if st.Source != "milestone" {
		t.Fatalf("source %q, want milestone", st.Source)
	}
}

func TestLocateRedundancy(t *testing.T) {
	ladder := Milestones("Nairobi", "Kisumu", []string{"Nakuru", "Kericho"})
	now := time.Now()

	// GPS only — still an answer.
	st := Locate(ladder, "", "", 0, &Position{Lat: -0.28, Lon: 35.29,
		RecordedAt: now.Add(-time.Hour)}, now)
	if st.Source != "gps" || !st.GPSStale {
		t.Fatalf("source %q stale %v, want gps/true", st.Source, st.GPSStale)
	}

	// Both paradigms speaking.
	st = Locate(ladder, "Nairobi", "", 0, &Position{RecordedAt: now}, now)
	if st.Source != "milestone+gps" || st.GPSStale {
		t.Fatalf("source %q stale %v, want milestone+gps/false", st.Source, st.GPSStale)
	}

	// Neither — honest silence.
	st = Locate(ladder, "", "", 0, nil, now)
	if st.Source != "none" || st.Index != -1 {
		t.Fatalf("source %q index %d, want none/-1", st.Source, st.Index)
	}
}