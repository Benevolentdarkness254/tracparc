package configsource

import (
	"fmt"
	"time"
)

// Domain is the reference-data domain an import/read targets. The string value
// is the wire + DB representation (see migrations 000007: domain IN
// ('depots','routes','vehicles','crew','staff','rates')) and the API path
// segment, so it must stay a plain string underneath.
type Domain string

const (
	Depots   Domain = "depots"
	Routes   Domain = "routes"
	Vehicles Domain = "vehicles"
	Crew     Domain = "crew"
	Staff    Domain = "staff"
	Rates    Domain = "rates"
)

// Valid reports whether d is one of the six known domains. Every entry point
// (HTTP handler, FileImporter, APIAdapter) gates on this before touching the DB
// or a source so an unknown domain fails as a 400, never a silent no-op.
func (d Domain) Valid() bool {
	switch d {
	case Depots, Routes, Vehicles, Crew, Staff, Rates:
		return true
	}
	return false
}

// Source is the provenance of a reference-data row (D2). The value is the
// CHECK-constrained string stored on every config table and import_reports
// (source IN ('api','file','manual')).
type Source string

const (
	SourceAPI    Source = "api"
	SourceFile   Source = "file"
	SourceManual Source = "manual"
)

// Row is one domain record as a string map. A map (not a struct per domain)
// keeps the pipeline source-agnostic: CSV, API and manual entry all produce the
// same shape, and the generic mirror endpoint can expose each domain's own
// columns without bespoke decoding. Values are strings because they arrive as
// CSV cells / JSON scalars and are compared after normalisation (comparable()).
type Row map[string]string

// Result is the outcome of diffing an incoming batch against the live mirror.
// Conflict rows are carried here for the response, but the authoritative
// conflict list (with existing/incoming/reason) is returned separately by Diff
// so a conflict is never silently folded into an applied change.
type Result struct {
	New       []Row `json:"new"`
	Updated   []Row `json:"updated"`
	Conflict  []Row `json:"conflict"`
	Unchanged int   `json:"unchanged"`
}

// Counts is the {new,updated,conflict,unchanged} summary persisted in
// import_reports.counts and rendered in the import outcome. Kept as a method so
// the four numbers can never drift out of sync with the slices they describe.
func (r Result) Counts() map[string]int {
	return map[string]int{
		"new":       len(r.New),
		"updated":   len(r.Updated),
		"conflict":  len(r.Conflict),
		"unchanged": r.Unchanged,
	}
}

// Conflict is one natural-key collision that needs a human decision (D2: never
// a silent merge). Existing/Incoming are the full rows so the review queue can
// show exactly what differs; the whole struct is JSON-serialised into
// import_reports.notes and read back by LatestConflicts, so the field tags are
// the on-the-wire contract the client's ImportConflict type mirrors.
type Conflict struct {
	Key      string `json:"key"`
	Existing Row    `json:"existing"`
	Incoming Row    `json:"incoming"`
	Reason   string `json:"reason"`
}

// Report is the audit row appended for every import attempt (dry-run, applied
// or conflict). It maps 1:1 to import_reports (migration 000007); the table has
// no UPDATE/DELETE grant, so a report is immutable evidence.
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

// ConfigState is the per-domain mode + freshness the client badges (D1: the
// source mode is chosen per domain). It mirrors domain_config and the client's
// ConfigStateRow; LastImportAt is nullable (a domain never imported yet).
type ConfigState struct {
	Domain         Domain     `json:"domain"`
	Mode           Source     `json:"mode"`
	LastImportAt   *time.Time `json:"last_import_at"`
	StaleAfterSecs int64      `json:"stale_after_secs"`
	Stale          bool       `json:"stale"`
}

// ValidationError is the operator-facing input fault (bad row, duplicate key,
// incomplete rate grid). It is a distinct type so the HTTP layer can surface it
// as a 400 with the reason, instead of a generic 500 — the operator's source
// file is wrong, not the server. Msg carries the human-readable reason.
type ValidationError struct {
	Msg string
}

func (e *ValidationError) Error() string { return e.Msg }

// Validationf builds a ValidationError with a formatted message, so validation
// sites read as `return Validationf("row %d: ...", i+1, ...)`.
func Validationf(format string, args ...any) *ValidationError {
	return &ValidationError{Msg: fmt.Sprintf(format, args...)}
}