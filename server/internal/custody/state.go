// Package custody defines the legal parcel life-cycle as a strict state machine;
// status is derived from the append-only event log, never stored on the parcel.
package custody

import (
	"fmt"
	"slices"
)

// Custody event types, in state-machine order; each is one immutable log row.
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

// next maps each event type to the events that may legally follow it.
var next = map[string][]string{
	Registered:       {PriceConfirmed},
	PriceConfirmed:   {PaymentConfirmed},
	PaymentConfirmed: {IDIssued},
	IDIssued:         {Dispatched},
	Dispatched: {InTransit, Arrived},
	InTransit:  {InTransit, Arrived},
	// Arrival is not the end: the parcel can board the next vehicle or be released.
	Arrived:  {InTransit, Released},
	Released: nil, // terminal state — nothing may follow
}

// status collapses fine-grained events into the coarse statuses shown to staff.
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

// Allowed: an empty from means no events yet, so only Registered may come first.
func Allowed(from, to string) bool {
	if from == "" {
		return to == Registered
	}
	return slices.Contains(next[from], to)
}

// StatusOf derives the parcel status from an event type; unknown maps to
// "unknown" so a bad sync payload is visible rather than silently treated as real.
func StatusOf(eventType string) string {
	if s, ok := status[eventType]; ok {
		return s
	}
	return "unknown"
}

// IllegalTransition is reported when an event would break the state machine; it
// carries parcel, last event and attempted event to diagnose a rejected sync.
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

// Known rejects malformed sync payloads early.
func Known(eventType string) bool {
	_, ok := next[eventType]
	return ok
}
