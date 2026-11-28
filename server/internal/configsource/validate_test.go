package configsource

import (
	"strings"
	"testing"
)

func TestNormalizePlate(t *testing.T) {
	cases := map[string]string{
		"KDA 123A":    "KDA 123A",
		"kda123a":     "KDA 123A",
		"kda-123-a":   "KDA 123A",
		" kda  123a ": "KDA 123A",
	}
	for in, want := range cases {
		if got := NormalizePlate(in); got != want {
			t.Errorf("NormalizePlate(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestParseStages(t *testing.T) {
	if got := ParseStages(`["Nakuru","Kericho"]`); len(got) != 2 || got[0] != "Nakuru" || got[1] != "Kericho" {
		t.Errorf("JSON stages = %v", got)
	}
	if got := ParseStages("Nakuru | Kericho"); len(got) != 2 || got[0] != "Nakuru" || got[1] != "Kericho" {
		t.Errorf("pipe stages = %v", got)
	}
	if got := ParseStages(""); len(got) != 0 {
		t.Errorf("empty stages = %v", got)
	}
}

func TestValidateRowValid(t *testing.T) {
	cases := []struct {
		d Domain
		r Row
	}{
		{Depots, Row{"name": "Nairobi"}},
		{Routes, Row{"origin": "Nairobi", "destination": "Kisumu", "stages": `["Nakuru","Kericho"]`}},
		{Vehicles, Row{"plate": "KDA 123A", "capacity_kg": "900"}},
		{Crew, Row{"phone": "+254700000002", "name": "Joseph", "role": "vehicle_crew"}},
		{Staff, Row{"phone": "+254700000001", "name": "Amina"}},
		{Rates, Row{"destination": "Kisumu", "size_class": "small", "fee": "450"}},
	}
	for _, c := range cases {
		if err := ValidateRow(c.d, c.r); err != nil {
			t.Errorf("ValidateRow(%s, %v) = %v, want nil", c.d, c.r, err)
		}
	}
}

func TestValidateRowInvalid(t *testing.T) {
	cases := []struct {
		name string
		d    Domain
		r    Row
		want string
	}{
		{"same endpoints", Routes, Row{"origin": "Nairobi", "destination": "Nairobi", "stages": `["A","B"]`}, "must differ"},
		{"one stage", Routes, Row{"origin": "Nairobi", "destination": "Kisumu", "stages": `["Nakuru"]`}, "at least 2"},
		{"bad plate", Vehicles, Row{"plate": "!!!", "capacity_kg": "900"}, "invalid plate"},
		{"bad capacity", Vehicles, Row{"plate": "KDA 123A", "capacity_kg": "abc"}, "capacity"},
		{"local phone", Crew, Row{"phone": "0712345678", "name": "Joseph"}, "E.164"},
		{"bad size", Rates, Row{"destination": "Kisumu", "size_class": "xl", "fee": "450"}, "size_class"},
		{"zero fee", Rates, Row{"destination": "Kisumu", "size_class": "small", "fee": "0"}, "positive"},
	}
	for _, c := range cases {
		err := ValidateRow(c.d, c.r)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: ValidateRow = %v, want error containing %q", c.name, err, c.want)
		}
	}
}

func TestValidateAllVehicleDuplicate(t *testing.T) {
	rows := []Row{
		{"plate": "KDA 123A", "capacity_kg": "900"},
		{"plate": "kda123a", "capacity_kg": "800"},
	}
	err := ValidateAll(Vehicles, rows)
	if err == nil || !strings.Contains(err.Error(), "duplicate plate") {
		t.Errorf("expected duplicate-plate error, got %v", err)
	}
}

func TestValidateAllRateGridCompleteness(t *testing.T) {
	// Kisumu has all 3 cells, Nakuru only small → incomplete grid must block.
	rows := []Row{
		{"destination": "Kisumu", "size_class": "small", "fee": "450"},
		{"destination": "Kisumu", "size_class": "medium", "fee": "700"},
		{"destination": "Kisumu", "size_class": "large", "fee": "1000"},
		{"destination": "Nakuru", "size_class": "small", "fee": "250"},
	}
	err := ValidateAll(Rates, rows)
	if err == nil || !strings.Contains(err.Error(), "incomplete") {
		t.Errorf("expected incomplete-grid error, got %v", err)
	}
}

func TestResultCounts(t *testing.T) {
	r := Result{New: []Row{{}}, Updated: []Row{{}, {}}, Conflict: []Row{{}}, Unchanged: 5}
	c := r.Counts()
	if c["new"] != 1 || c["updated"] != 2 || c["conflict"] != 1 || c["unchanged"] != 5 {
		t.Errorf("Counts = %v", c)
	}
}
