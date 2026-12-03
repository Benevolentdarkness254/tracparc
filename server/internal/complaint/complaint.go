// Package complaint holds the ticket workflow rules: issue types, forward-only
// status progression, and the display ticket id.
package complaint

import (
	"fmt"
	"slices"
)

// IssueTypes is the closed set; 'lost' also unlocks the custody loss report.
var IssueTypes = []string{"lost", "delayed", "damaged", "wrong_recipient", "other"}

// ValidIssue reports whether s is an allowed issue type.
func ValidIssue(s string) bool { return slices.Contains(IssueTypes, s) }

const (
	ActionAssign  = "assign"
	ActionRespond = "respond"
	ActionClose   = "close"
)

// Transition is forward-only and never skips a rung; re-assigning an assigned
// ticket is allowed (ops may reroute it).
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

// Ticket renders the display id (C-0001); the numeric id stays the API key.
func Ticket(id int64) string { return fmt.Sprintf("C-%04d", id) }
