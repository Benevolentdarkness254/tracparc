package configsource

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"tracparc/server/internal/db"
)

// RunOutcome is what the HTTP layer renders after an import attempt.
type RunOutcome struct {
	Domain    Domain         `json:"domain"`
	Source    Source         `json:"source"`
	Outcome   string         `json:"outcome"` // dry_run | applied | conflict
	Result    Result         `json:"result"`
	Conflicts []Conflict     `json:"conflicts,omitempty"`
	Counts    map[string]int `json:"counts"`
	Digest    string         `json:"digest"`
}

// Run is the single import orchestrator shared by every source. Fetch happens
// outside the transaction (network/file I/O must not hold a DB tx open); the
// diff, report and any apply happen in ONE tenant-scoped transaction.
//
// D2 / spec §6: if ANY collision is found the whole import is blocked — no
// partial apply — and the conflicts are persisted in the report notes for the
// review queue. A dry run likewise writes a report but changes no config rows.
func Run(ctx context.Context, pool *db.Pool, saccoID, actorID int64, d Domain, adapter SourceAdapter, dryRun bool, fileName string) (RunOutcome, error) {
	rows, err := adapter.Fetch(ctx, d)
	if err != nil {
		return RunOutcome{}, fmt.Errorf("fetch %s from %s: %w", d, adapter.Source(), err)
	}
	out := RunOutcome{Domain: d, Source: adapter.Source(), Digest: adapter.Digest()}

	err = db.WithTx(ctx, pool, saccoID, func(tx db.Tx) error {
		res, conflicts, err := Diff(ctx, tx, d, rows)
		if err != nil {
			return err
		}
		// Diff returns conflicts in a separate []Conflict, not in res.Conflict,
		// so res.Counts() reports conflict:0. Fold the real conflict count in
		// for both the HTTP response and the import_reports audit row.
		counts := res.Counts()
		if len(conflicts) > 0 {
			counts["conflict"] = len(conflicts)
			res.Conflict = make([]Row, len(conflicts))
			for i, c := range conflicts {
				res.Conflict[i] = c.Incoming
			}
		}
		out.Result = res
		out.Counts = counts
		out.Conflicts = conflicts

		base := Report{SaccoID: saccoID, Domain: d, Source: adapter.Source(),
			FileName: fileName, SHA256: adapter.Digest(), Counts: counts, ActorID: actorID}

		if len(conflicts) > 0 {
			notes, _ := json.Marshal(conflicts)
			base.Outcome = "conflict"
			base.Notes = string(notes)
			out.Outcome = "conflict"
			return writeReport(ctx, tx, base)
		}
		if dryRun {
			base.Outcome = "dry_run"
			out.Outcome = "dry_run"
			return writeReport(ctx, tx, base)
		}
		base.Outcome = "applied"
		out.Outcome = "applied"
		return Apply(ctx, tx, saccoID, actorID, d, adapter.Source(), res, base)
	})
	if err != nil {
		return RunOutcome{}, err
	}
	if len(out.Conflicts) == 0 {
		out.Conflicts = nil
	}
	return out, nil
}

// writeReport appends an audit row without touching config tables. Used for
// dry-run and conflict outcomes; Apply writes its own report for real applies.
func writeReport(ctx context.Context, tx db.Tx, rep Report) error {
	counts, _ := json.Marshal(rep.Counts)
	_, err := tx.Exec(ctx,
		`INSERT INTO import_reports
           (sacco_id, domain, source, file_name, file_sha256, outcome, counts, notes, actor_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		rep.SaccoID, string(rep.Domain), string(rep.Source), rep.FileName, rep.SHA256,
		rep.Outcome, string(counts), rep.Notes, rep.ActorID)
	return err
}

// ListActive returns the live (non-retired) rows for a domain in stable id
// order — the read side used by pickers and registry screens. Runs inside the
// caller's RLS-scoped transaction.
func ListActive(ctx context.Context, tx db.Tx, d Domain) ([]Row, error) {
	t := target(d)
	if t.from == "" {
		return nil, fmt.Errorf("unknown domain %q", d)
	}
	rows, err := tx.Query(ctx, fmt.Sprintf("SELECT %s FROM %s WHERE %s ORDER BY %s",
		t.columns, t.from, t.active, t.orderBy))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Row, 0)
	for rows.Next() {
		r, err := scanRow(d, rows)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// LatestConflicts returns the conflicts from the most recent conflict report
// for a domain — the review queue. Conflicts are immutable evidence in the
// append-only report, so re-importing does not erase an unresolved decision.
func LatestConflicts(ctx context.Context, tx db.Tx, saccoID int64, d Domain) ([]Conflict, error) {
	var notes *string
	err := tx.QueryRow(ctx,
		`SELECT notes FROM import_reports
          WHERE sacco_id=$1 AND domain=$2 AND outcome='conflict'
          ORDER BY id DESC LIMIT 1`, saccoID, string(d)).Scan(&notes)
	if err != nil {
		// No conflict report yet means nothing pending review.
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if notes == nil || *notes == "" {
		return nil, nil
	}
	var conflicts []Conflict
	if err := json.Unmarshal([]byte(*notes), &conflicts); err != nil {
		return nil, fmt.Errorf("decode conflict report: %w", err)
	}
	return conflicts, nil
}

// ConfigStates reads the per-domain mode + freshness the client badges.
func ConfigStates(ctx context.Context, tx db.Tx, saccoID int64) ([]ConfigState, error) {
	rows, err := tx.Query(ctx,
		`SELECT domain, mode, last_import_at, stale_after_secs,
		        (last_import_at IS NULL OR last_import_at + (stale_after_secs || ' seconds')::interval < now()) AS stale
		   FROM domain_config WHERE sacco_id=$1 ORDER BY domain`, saccoID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	states := make([]ConfigState, 0)
	for rows.Next() {
		var s ConfigState
		var mode string
		if err := rows.Scan(&s.Domain, &mode, &s.LastImportAt, &s.StaleAfterSecs, &s.Stale); err != nil {
			return nil, err
		}
		s.Mode = Source(mode)
		states = append(states, s)
	}
	return states, rows.Err()
}

// ImportReport is one audit row rendered by the history endpoint.
type ImportReport struct {
	ID        int64          `json:"id"`
	Domain    Domain         `json:"domain"`
	Source    Source         `json:"source"`
	FileName  string         `json:"file_name"`
	Outcome   string         `json:"outcome"`
	Counts    map[string]int `json:"counts"`
	Notes     string         `json:"notes,omitempty"`
	CreatedAt time.Time      `json:"created_at"`
}

// RecentReports returns the last N import audit rows for a SACCO.
func RecentReports(ctx context.Context, tx db.Tx, saccoID int64, limit int) ([]ImportReport, error) {
	rows, err := tx.Query(ctx,
		`SELECT id, domain, source, file_name, outcome, counts, COALESCE(notes,''), created_at
		   FROM import_reports WHERE sacco_id=$1 ORDER BY id DESC LIMIT $2`, saccoID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]ImportReport, 0)
	for rows.Next() {
		var r ImportReport
		var domain, source string
		var counts []byte
		if err := rows.Scan(&r.ID, &domain, &source, &r.FileName, &r.Outcome, &counts, &r.Notes, &r.CreatedAt); err != nil {
			return nil, err
		}
		r.Domain, r.Source = Domain(domain), Source(source)
		_ = json.Unmarshal(counts, &r.Counts)
		out = append(out, r)
	}
	return out, rows.Err()
}
