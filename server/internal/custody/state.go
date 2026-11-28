// Package custody defines the legal life-cycle of a parcel as a strict state
// machine. Status is never stored on a parcel row; it is derived from the
// append-only custody event log through these tables, so the log alone decides
// what a parcel's state is (a core proposal guarantee).
package custody

import (
	"fmt"
	"slices"
)

// Custody event types, in the order the state machine expects them.
// Each is one immutable row in the custody event log.
const (
	Registered       = "registered"
	PriceConfirmed   = "price_confirmed"
	PaymentConfirmed = "payment_confirmed"
	IDIssued         = "id_issued"
	Dispatched       = "dispatched"
	InTransit        = "in_transit"
	Arrived          = "arrived"
	Released         = "released"
)

// next maps each event type to the event types that may legally follow it.
// A transition not listed here is rejected, which keeps the log consistent
// even if two devices go offline and sync out of order later.
var next = map[string][]string{
	Registered:       {PriceConfirmed},
	PriceConfirmed:   {PaymentConfirmed},
	PaymentConfirmed: {IDIssued},
	IDIssued:         {Dispatched},
	// A parcel in transit can be re-confirmed in transit (e.g. handover between
	// vehicles) or arrive; a package not yet in transit cannot jump to Arrived.
	Dispatched: {InTransit, Arrived},
	InTransit:  {InTransit, Arrived},
	// An arrival at an intermediate depot is not the end: the parcel can
	// board the next vehicle, or be released at its destination. Only the
	// release event ends the chain.
	Arrived:  {InTransit, Released},
	Released: nil, // terminal state — nothing may follow
}

// status groups event types into the coarse user-facing parcel statuses shown
// to SACCO staff. Several fine-grained events collapse into one status
// (e.g. everything up to IDIssued still reads "registered").
var status = map[string]string{
	Registered:       "registered",
	PriceConfirmed:   "registered",
	PaymentConfirmed: "registered",
	IDIssued:         "registered",
	Dispatched:       "with_vehicle",
	InTransit:        "in_transit",
	Arrived:          "at_depot",
	Released:         "delivered",
}

// Allowed reports whether recording event type `to` is legal when the parcel's
// most recent event was `from`. An empty `from` means the parcel has no events
// yet, so the only legal first event is Registered.
func Allowed(from, to string) bool {
	if from == "" {
		return to == Registered
	}
	return slices.Contains(next[from], to)
}

// StatusOf maps a custody event type to the parcel status it implies. This is
// the derivation step: callers replay/inspect the event log and get ordinary
// parcel statuses from here. Unknown event types map to "unknown" so a bug or
// a bad sync payload is visible rather than silently treated as a real status.
func StatusOf(eventType string) string {
	if s, ok := status[eventType]; ok {
		return s
	}
	return "unknown"
}

// IllegalTransition is returned/reported when an event would move a parcel
// between states in a way the state machine forbids. It carries enough
// context (parcel, actual last event, attempted event) to diagnose the
// rejected payload, which matters when it came off a sync queue.
type IllegalTransition struct {
	ParcelCode string
	From       string
	To         string
}

func (e *IllegalTransition) Error() string {
	from := e.From
	if from == "" {
		from = "(no events yet)"
	}
	return fmt.Sprintf("illegal transition for parcel %s: %s -> %s", e.ParcelCode, from, e.To)
}

// Known reports whether eventType is an event type the state machine knows.
// Use it to reject malformed sync payloads early instead of discovering them
// at transition-check time.
func Known(eventType string) bool {
	_, ok := next[eventType]
	return ok
}
