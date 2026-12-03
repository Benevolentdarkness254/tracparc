package custody

import "testing"

// The state machine is small, total and testable without a database —
// so it is tested exhaustively. This table is the executable form of the
// claim "a parcel cannot be delivered at a depot it never reached".
func TestAllowed(t *testing.T) {
	cases := []struct {
		from, to string
		want     bool
	}{
		{"", Registered, true},  // a chain starts with registration
		{"", Dispatched, false}, // ...and nothing else
		{Registered, PriceConfirmed, true},
		{Registered, Dispatched, false}, // no skipping ahead
		{PaymentConfirmed, IDIssued, true},
		{IDIssued, Dispatched, true},
		{Dispatched, Arrived, true},   // short route
		{Dispatched, InTransit, true}, // long route
		{InTransit, InTransit, true},  // intermediate handover
		{InTransit, Arrived, true},
		{Arrived, InTransit, true},    // leaves an intermediate depot
		{Arrived, Released, true},     // final release
		{InTransit, Released, false},  // delivered without arriving
		{Dispatched, Released, false}, // delivered without arriving
		{Registered, Released, false}, // the shortest illegal shortcut
		{Released, Arrived, false},    // terminal
		{Released, Registered, false}, // terminal
	}
	for _, c := range cases {
		if got := Allowed(c.from, c.to); got != c.want {
			t.Errorf("Allowed(%q, %q) = %v, want %v", c.from, c.to, got, c.want)
		}
	}
}

// StatusOf's grouping is part of the client API surface (SMS and app
// wording), so the mapping is pinned by test just like the transitions
// are — including the unknown-event case, which must stay visible rather
// than be silently mapped onto a real status.
func TestStatusOf(t *testing.T) {
	cases := map[string]string{
		Registered: "registered",
		IDIssued:   "registered",
		Dispatched: "with_vehicle",
		InTransit:  "in_transit",
		Arrived:    "at_depot",
		Released:   "delivered",
		"nonsense": "unknown",
	}
	for in, want := range cases {
		if got := StatusOf(in); got != want {
			t.Errorf("StatusOf(%q) = %q, want %q", in, got, want)
		}
	}
}

// The error message is diagnostic payload, not prose: it is shown to
// operators investigating rejected sync-queue events, so its exact shape
// is asserted to catch accidental regressions in the format.
func TestIllegalTransitionMessage(t *testing.T) {
	e := &IllegalTransition{ParcelCode: "TP-1", From: "in_transit", To: "released"}
	if e.Error() != "illegal transition for parcel TP-1: in_transit -> released" {
		t.Errorf("unexpected message: %s", e.Error())
	}
}

// The authority matrix, same exhaustive style as the state machine. The
// matrix is reconciled with ANCHOR §8: depot handlers confirm money at the
// counter and check ownership at pickup; crews record transit; observers
// and tech_admins never originate custody events.
func TestRoleMay(t *testing.T) {
	cases := []struct {
		role, event string
		want        bool
	}{
		{"parcel_ops_manager", PriceConfirmed, true},
		{"vehicle_crew", PriceConfirmed, false},
		{"depot_handler", Released, true},
		{"parcel_ops_manager", Released, true}, // §6.12 lost-code override
		{"vehicle_crew", Released, false},
		{"sender", Released, false},
		{"observer", Registered, false}, // observers never write (Part 4)
		{"", Registered, false},
		// The customer registers their own parcel (D17): one person sends AND
		// receives, so 'customer' is the role — 'sender' is only a per-parcel
		// DERIVED label and holds no authority of its own.
		{"customer", Registered, true},
		{"sender", Registered, false},
		{"depot_handler", Registered, true},
		{"depot_handler", PaymentConfirmed, true},
		{"vehicle_crew", InTransit, true},
		// The hand-over belongs to the depot counter (D12): the depot names
		// the truck the parcel goes onto, so the vehicle the crew member
		// drives can be trusted to be a real one.
		{"depot_handler", Dispatched, true},
		{"vehicle_crew", Dispatched, false},
		{"depot_handler", IDIssued, true},
		{"tech_admin", Registered, false}, // maintenance never originates
	}
	for _, c := range cases {
		if got := roleMay(c.role, c.event); got != c.want {
			t.Errorf("roleMay(%q, %q) = %v, want %v", c.role, c.event, got, c.want)
		}
	}
}
