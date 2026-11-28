package complaint

import "testing"

func TestTransitionForwardOnly(t *testing.T) {
	cases := []struct {
		action, from, wantTo string
		wantOK               bool
	}{
		{ActionAssign, "open", "assigned", true},
		{ActionAssign, "assigned", "assigned", true}, // reroute allowed
		{ActionRespond, "assigned", "responded", true},
		{ActionClose, "responded", "closed", true},
		// illegal: skipping rungs or going backwards
		{ActionRespond, "open", "", false},
		{ActionClose, "assigned", "", false},
		{ActionClose, "open", "", false},
		{ActionAssign, "closed", "", false},
		{ActionRespond, "closed", "", false},
		{ActionClose, "closed", "", false},
		{"delete", "open", "", false}, // unknown action
	}
	for _, c := range cases {
		to, ok := Transition(c.action, c.from)
		if ok != c.wantOK || to != c.wantTo {
			t.Errorf("Transition(%q,%q) = %q/%v, want %q/%v",
				c.action, c.from, to, ok, c.wantTo, c.wantOK)
		}
	}
}

func TestValidIssue(t *testing.T) {
	for _, s := range IssueTypes {
		if !ValidIssue(s) {
			t.Errorf("ValidIssue(%q) = false, want true", s)
		}
	}
	for _, s := range []string{"", "stolen", "LOST", "other "} {
		if ValidIssue(s) {
			t.Errorf("ValidIssue(%q) = true, want false", s)
		}
	}
}

func TestTicket(t *testing.T) {
	if got := Ticket(1); got != "C-0001" {
		t.Errorf("Ticket(1) = %q, want C-0001", got)
	}
	if got := Ticket(1042); got != "C-1042" {
		t.Errorf("Ticket(1042) = %q, want C-1042", got)
	}
}
