// Package complaint holds the ticketing workflow rules: the closed set of
// issue types a customer may raise, the forward-only status progression, and
// the human-facing ticket id. Keeping the transition rule here (not in the
// handler) means it is testable and enforced consistently, the same way the
// custody state machine lives in package custody.
//
// Workflow (ANCHOR §13 vi): a customer raises a ticket (open); a parcel ops
// manager assigns it to a depot manager/handler (assigned); the assignee
// responds (responded); the ticket is closed with a recorded resolution
// (closed). A customer only ever watches this progression — they cannot
// assign, respond or close.
package complaint

import (
	"fmt"
	"slices"
)

// IssueTypes is the closed set the client offers when raising a ticket.
// 'lost' additionally unlocks the custody-history loss report.
var IssueTypes = []string{"lost", "delayed", "damaged", "wrong_recipient", "other"}

// ValidIssue reports whether s is an allowed issue type.
func ValidIssue(s string) bool { return slices.Contains(IssueTypes, s) }

// Actions a manager/assignee may take on a ticket.
const (
	ActionAssign  = "assign"
	ActionRespond = "respond"
	ActionClose   = "close"
)

// Transition maps an action + current status to the next status. ok is
// false when the action is unknown or the ticket is not in a state that
// allows it — the progression is forward-only and never skips a rung.
// Re-assigning an already-assigned ticket is allowed (ops may reroute it).
func Transition(action, from string) (to string, ok bool) {
	switch action {
	case ActionAssign:
		if from == "open" || from == "assigned" {
			return "assigned", true
		}
	case ActionRespond:
		if from == "assigned" {
			return "responded", true
		}
	case ActionClose:
		if from == "responded" {
			return "closed", true
		}
	}
	return "", false
}

// Ticket renders the human-facing id (C-0001) from the database identity.
// The numeric id stays the API key; the formatted ticket is for display.
func Ticket(id int64) string { return fmt.Sprintf("C-%04d", id) }
