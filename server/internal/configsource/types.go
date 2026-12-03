package configsource

import (
	"fmt"
	"time"
)

// Domain is the reference-data domain; the string value is the wire/DB/API form.
type Domain string

const (
	Depots   Domain = "depots"
	Routes   Domain = "routes"
	Vehicles Domain = "vehicles"
	Crew     Domain = "crew"
	Staff    Domain = "staff"
	Rates    Domain = "rates"
)

// Valid gates every entry point so an unknown domain fails as a 400, never a no-op.
func (d Domain) Valid() bool {
	switch d {
	case Depots, Routes, Vehicles, Crew, Staff, Rates:
		return true
	}
	return false
}

// Source is the provenance of a row (D2): 'api', 'file' or 'manual'.
type Source string

const (
	SourceAPI    Source = "api"
	SourceFile   Source = "file"
	SourceManual Source = "manual"
)

// Row is one domain record as a string map, keeping the pipeline source-agnostic:
// CSV, API and manual entry all produce this shape.
type Row map[string]string

// Result is the outcome of diffing a batch against the live mirror; the authoritative
// conflict list is returned separately by Diff, never folded into an applied change.
type Result struct {
	New       []Row `json:"new"`
	Updated   []Row `json:"updated"`
	Conflict  []Row `json:"conflict"`
	Unchanged int   `json:"unchanged"`
}

// Counts is the {new,updated,conflict,unchanged} summary.
func (r Result) Counts() map[string]int {
	return map[string]int{
		"new":       len(r.New),
		"updated":   len(r.Updated),
		"conflict":  len(r.Conflict),
		"unchanged": r.Unchanged,
	}
}

// Conflict is a natural-key collision needing a human decision (D2: never silent
// merge); the field tags are the on-the-wire contract the client mirrors.
type Conflict struct {
	Key      string `json:"key"`
	Existing Row    `json:"existing"`
	Incoming Row    `json:"incoming"`
	Reason   string `json:"reason"`
}

// Report is the immutable audit row appended for every attempt; the table has no
// UPDATE/DELETE grant.
type Report struct {
	SaccoID  int64          `json:"sacco_id"`
	Domain   Domain         `json:"domain"`
	Source   Source         `json:"source"`
	FileName string         `json:"file_name"`
	SHA256   string         `json:"file_sha256"`
	Outcome  string         `json:"outcome"` // dry_run | applied | conflict | failed
	Counts   map[string]int `json:"counts"`
	Notes    string         `json:"notes,omitempty"`
	ActorID  int64          `json:"actor_id"`
}

// ConfigState is the per-domain mode + freshness (D1); LastImportAt may be null.
type ConfigState struct {
	Domain         Domain     `json:"domain"`
	Mode           Source     `json:"mode"`
	LastImportAt   *time.Time `json:"last_import_at"`
	StaleAfterSecs int64      `json:"stale_after_secs"`
	Stale          bool       `json:"stale"`
}

// ValidationError is an operator input fault, surfaced as a 400 rather than a 500;
// Msg carries the human-readable reason.
type ValidationError struct {
	Msg string
}

func (e *ValidationError) Error() string { return e.Msg }

// Validationf builds a ValidationError with a formatted message.
func Validationf(format string, args ...any) *ValidationError {
	return &ValidationError{Msg: fmt.Sprintf(format, args...)}
}