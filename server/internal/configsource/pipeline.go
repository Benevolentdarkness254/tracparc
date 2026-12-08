package configsource

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"tracparc/server/internal/db"
)

// targetSpec: a domain's live mirror (FROM, columns in scan order, active filter,
// ordering). Crew/Staff join users to sacco_memberships (the role lives in the
// belonging, D17). imported_at is never selected — it is a timestamptz, not a string.
type targetSpec struct {
	from    string
	columns string
	active  string
	orderBy string
}

// target returns the live-mirror spec for a domain.
func target(d Domain) targetSpec {
	switch d {
	case Depots:
		return targetSpec{
			from:    "depots",
			columns: "id, name, source, latitude, longitude, external_id",
			active:  "retired_at IS NULL",
			orderBy: "id",
		}
	case Routes:
		return targetSpec{
			from:    "routes",
			columns: "id, origin, destination, stages, source, external_id",
			active:  "retired_at IS NULL",
			orderBy: "id",
		}
	case Vehicles:
		return targetSpec{
			from:    "vehicles",
			columns: "id, plate, capacity_kg, source, external_id",
			active:  "retired_at IS NULL",
			orderBy: "id",
		}
	case Crew, Staff:
		// Exclude customer memberships: the roster feeds crew/depot pickers only.
		return targetSpec{
			from: `sacco_memberships m
                   JOIN users u ON u.id = m.user_id
                   JOIN roles r ON r.id = m.role_id`,
			columns: "m.id, u.name, u.phone, r.name, m.source, m.external_id",
			active:  "m.retired_at IS NULL AND u.retired_at IS NULL AND r.name <> 'customer'",
			orderBy: "m.id",
		}
	case Rates:
		return targetSpec{
			from:    "price_rates",
			columns: "id, destination, size_class, fee, source, external_id",
			active:  "retired_at IS NULL",
			orderBy: "id",
		}
	}
	return targetSpec{}
}

// loadActive reads active rows keyed by natural key, inside the RLS-scoped tx.
func loadActive(ctx context.Context, tx db.Tx, d Domain) (map[string]Row, error) {
	t := target(d)
	q := fmt.Sprintf("SELECT %s FROM %s WHERE %s", t.columns, t.from, t.active)
	rows, err := tx.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]Row{}
	for rows.Next() {
		r, err := scanRow(d, rows)
		if err != nil {
			return nil, err
		}
		out[naturalKey(d, r)] = r
	}
	return out, rows.Err()
}

func scanRow(d Domain, rows pgx.Rows) (Row, error) {
	r := Row{}
	switch d {
	case Depots:
		var id int64
		var name, source string
		var lat, lon *float64
		var ext *string
		if err := rows.Scan(&id, &name, &source, &lat, &lon, &ext); err != nil {
			return nil, err
		}
		r["name"] = name
		r["source"] = source
		r["id"] = fmt.Sprint(id)
		if lat != nil {
			r["latitude"] = strconv.FormatFloat(*lat, 'f', -1, 64)
		}
		if lon != nil {
			r["longitude"] = strconv.FormatFloat(*lon, 'f', -1, 64)
		}
		if ext != nil {
			r["external_id"] = *ext
		}
	case Routes:
		var id int64
		var origin, destination, source string
		var stages []byte
		var ext *string
		if err := rows.Scan(&id, &origin, &destination, &stages, &source, &ext); err != nil {
			return nil, err
		}
		r["origin"], r["destination"], r["source"] = origin, destination, source
		r["stages"] = string(stages)
		r["id"] = fmt.Sprint(id)
		if ext != nil {
			r["external_id"] = *ext
		}
	case Vehicles:
		var id int64
		var plate, source string
		var capacity string
		var ext *string
		if err := rows.Scan(&id, &plate, &capacity, &source, &ext); err != nil {
			return nil, err
		}
		r["plate"], r["capacity_kg"], r["source"] = plate, capacity, source
		r["id"] = fmt.Sprint(id)
		if ext != nil {
			r["external_id"] = *ext
		}
	case Crew, Staff:
		// id is the membership id; source/external_id record the belonging's provenance.
		var id int64
		var name, phone, role, source string
		var ext *string
		if err := rows.Scan(&id, &name, &phone, &role, &source, &ext); err != nil {
			return nil, err
		}
		r["name"], r["phone"], r["role"], r["source"] = name, phone, role, source
		r["id"] = fmt.Sprint(id)
		if ext != nil {
			r["external_id"] = *ext
		}
	case Rates:
		var id int64
		var destination, sizeClass, source string
		var fee string
		var ext *string
		if err := rows.Scan(&id, &destination, &sizeClass, &fee, &source, &ext); err != nil {
			return nil, err
		}
		r["destination"], r["size_class"], r["fee"], r["source"] = destination, sizeClass, fee, source
		r["id"] = fmt.Sprint(id)
		if ext != nil {
			r["external_id"] = *ext
		}
	}
	return r, nil
}

// businessColumns are a row's DATA fields, the only ones the diff compares, so
// provenance and source-only columns never show up as phantom updates.
func businessColumns(d Domain) []string {
	switch d {
	case Depots:
		return []string{"name"}
	case Routes:
		return []string{"origin", "destination", "stages"}
	case Vehicles:
		return []string{"plate", "capacity_kg"}
	case Crew, Staff:
		return []string{"name", "phone", "role"}
	case Rates:
		return []string{"destination", "size_class", "fee"}
	}
	return nil
}

// comparable normalises values so formatting differences are not false updates.
func comparable(d Domain, r Row) Row {
	out := Row{}
	for _, k := range businessColumns(d) {
		out[k] = strings.TrimSpace(r[k])
	}
	switch d {
	case Vehicles:
		out["plate"] = NormalizePlate(r["plate"])
	case Routes:
		out["stages"] = string(stagesJSON(ParseStages(r["stages"])))
	case Rates:
		if f, ok := parseNum(r["fee"]); ok {
			out["fee"] = fmt.Sprintf("%.2f", f)
		}
	case Crew, Staff:
		// Compare role after the same defaulting the write path applies.
		out["role"] = importRole(d, r)
	}
	return out
}

func stagesJSON(stages []string) []byte {
	if stages == nil {
		stages = []string{}
	}
	b, _ := json.Marshal(stages)
	return b
}

func parseNum(s string) (float64, bool) {
	var f float64
	_, err := fmt.Sscanf(strings.TrimSpace(s), "%f", &f)
	return f, err == nil
}

// Diff classifies incoming rows as NEW, UPDATED or unchanged; a same-key row with
// a different external_id is a CONFLICT and is never applied (D2: never silent merge).
func Diff(ctx context.Context, tx db.Tx, d Domain, incoming []Row) (Result, []Conflict, error) {
	if err := ValidateAll(d, incoming); err != nil {
		return Result{}, nil, err
	}
	existing, err := loadActive(ctx, tx, d)
	if err != nil {
		return Result{}, nil, err
	}
	var res Result
	var conflicts []Conflict
	seen := map[string]bool{}
	for _, row := range incoming {
		key := naturalKey(d, row)
		seen[key] = true
		cur, found := existing[key]
		if !found {
			res.New = append(res.New, row)
			continue
		}
		// external_id collision: same natural key, different stable id → review.
		if cur["external_id"] != "" && row["external_id"] != "" && cur["external_id"] != row["external_id"] {
			conflicts = append(conflicts, Conflict{
				Key: key, Existing: cur, Incoming: row,
				Reason: "same natural key, different external_id — needs human decision",
			})
			continue
		}
		if sameBusiness(d, cur, row) {
			res.Unchanged++
		} else {
			res.Updated = append(res.Updated, row)
		}
	}
	return res, conflicts, nil
}

func sameBusiness(d Domain, a, b Row) bool {
	ca, cb := comparable(d, a), comparable(d, b)
	if len(ca) != len(cb) {
		return false
	}
	for k, v := range ca {
		if cb[k] != v {
			return false
		}
	}
	return true
}

// Apply writes a diff in one transaction: inserts, updates, the import report and
// domain_config freshness. Caller owns the tx; conflicts must be resolved first.
func Apply(ctx context.Context, tx db.Tx, saccoID, actorID int64, d Domain, src Source, r Result, rep Report) error {
	for _, row := range r.New {
		if err := upsert(ctx, tx, saccoID, actorID, d, src, row, false); err != nil {
			return fmt.Errorf("insert %s: %w", naturalKey(d, row), err)
		}
	}
	for _, row := range r.Updated {
		if err := upsert(ctx, tx, saccoID, actorID, d, src, row, true); err != nil {
			return fmt.Errorf("update %s: %w", naturalKey(d, row), err)
		}
	}
	counts, _ := json.Marshal(r.Counts())
	_, err := tx.Exec(ctx,
		`INSERT INTO import_reports
           (sacco_id, domain, source, file_name, file_sha256, outcome, counts, notes, actor_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		saccoID, string(d), string(rep.Source), rep.FileName, rep.SHA256, rep.Outcome,
		string(counts), rep.Notes, actorID)
	if err != nil {
		return fmt.Errorf("write import report: %w", err)
	}
	_, err = tx.Exec(ctx,
		`INSERT INTO domain_config (sacco_id, domain, mode, last_import_at, last_source, updated_at)
         VALUES ($1,$2,$3,now(),$4,now())
         ON CONFLICT (sacco_id, domain) DO UPDATE SET
           mode=EXCLUDED.mode, last_import_at=now(), last_source=EXCLUDED.last_source, updated_at=now()`,
		saccoID, string(d), string(src), string(src))
	if err != nil {
		return fmt.Errorf("update domain config: %w", err)
	}
	return nil
}

// UpsertRow is the manual-entry write path; it reuses the same SQL as imports,
// so the source modes and retire-never-delete cannot be bypassed.
func UpsertRow(ctx context.Context, tx db.Tx, saccoID, actorID int64, d Domain, src Source, row Row, update bool) error {
	return upsert(ctx, tx, saccoID, actorID, d, src, row, update)
}

// RetireRows is the manual removal path. D2: removal is retired_at = now(), never
// DELETE (a delete would rewrite history); every predicate carries sacco_id, and the
// retired_at IS NULL guard makes retries idempotent. actorID is error context only.
func RetireRows(ctx context.Context, tx db.Tx, saccoID, actorID int64, d Domain, rows []Row) error {
	for _, row := range rows {
		var err error
		switch d {
		case Depots:
			_, err = tx.Exec(ctx, `UPDATE depots SET retired_at=now()
				WHERE sacco_id=$1 AND lower(name)=lower($2) AND retired_at IS NULL`,
				saccoID, strings.TrimSpace(row["name"]))
		case Routes:
			_, err = tx.Exec(ctx, `UPDATE routes SET retired_at=now()
				WHERE sacco_id=$1 AND origin=$2 AND destination=$3 AND retired_at IS NULL`,
				saccoID, strings.TrimSpace(row["origin"]), strings.TrimSpace(row["destination"]))
		case Vehicles:
			_, err = tx.Exec(ctx, `UPDATE vehicles SET retired_at=now()
				WHERE sacco_id=$1 AND plate=$2 AND retired_at IS NULL`,
				saccoID, NormalizePlate(row["plate"]))
		case Rates:
			// D1: the handler re-checks grid completeness first, so a whole destination
			// retires atomically — never one cell.
			_, err = tx.Exec(ctx, `UPDATE price_rates SET retired_at=now()
				WHERE sacco_id=$1 AND destination=$2 AND size_class=$3 AND retired_at IS NULL`,
				saccoID, strings.TrimSpace(row["destination"]), row["size_class"])
		case Crew, Staff:
			err = retireUser(ctx, tx, saccoID, d, row)
		default:
			return fmt.Errorf("unsupported domain %q", d)
		}
		if err != nil {
			return fmt.Errorf("retire %s %s (actor %d): %w", d, naturalKey(d, row), actorID, err)
		}
	}
	return nil
}

// retireUser ends a person's BELONGING here, never the person (D2/D17): they may
// belong to another SACCO, and the custody log still points at their id. The person
// is resolved first through import_retire_person, since crew_members keys on user_id.
func retireUser(ctx context.Context, tx db.Tx, saccoID int64, d Domain, row Row) error {
	phone := row["phone"]
	var userID *int64
	if err := tx.QueryRow(ctx, `SELECT user_id_by_phone($1)`, phone).Scan(&userID); err != nil {
		return err
	}
	if userID == nil {
		return nil // unknown phone — nothing to retire
	}
	var retired bool
	if err := tx.QueryRow(ctx, `SELECT import_retire_person($1,$2)`, phone, saccoID).Scan(&retired); err != nil {
		return err
	}
	if d == Crew {
		// The crew_members row must go too, or the person lingers in crew pickers
		// and blocks a clean re-import of the same (sacco, user_id).
		if _, err := tx.Exec(ctx, `UPDATE crew_members SET retired_at=now()
			WHERE sacco_id=$1 AND user_id=$2 AND retired_at IS NULL`, saccoID, *userID); err != nil {
			return err
		}
	}
	return nil
}

// upsert inserts a row or updates its business fields by natural key; D2: never
// DELETE — retire instead if a reconciliation needs to remove a row.
func upsert(ctx context.Context, tx db.Tx, saccoID, actorID int64, d Domain, src Source, row Row, update bool) error {
	ext := row["external_id"]
	var extArg any
	if ext != "" {
		extArg = ext
	}
	importedBy := any(actorID)
	switch d {
	case Depots:
		if update {
			_, err := tx.Exec(ctx, `UPDATE depots SET name=$3, source=$4, external_id=COALESCE($5,external_id), imported_at=now(), imported_by=$6
				WHERE sacco_id=$1 AND lower(name)=lower($2) AND retired_at IS NULL`, saccoID, row["name"], row["name"], string(src), extArg, importedBy)
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO depots (sacco_id,name,source,external_id,imported_by) VALUES ($1,$2,$3,$4,$5)`, saccoID, row["name"], string(src), extArg, importedBy)
		return err
	case Routes:
		stages := string(stagesJSON(ParseStages(row["stages"])))
		if update {
			_, err := tx.Exec(ctx, `UPDATE routes SET stages=$3::jsonb, source=$4, external_id=COALESCE($5,external_id), imported_at=now(), imported_by=$6
				WHERE sacco_id=$1 AND origin=$2 AND destination=$7 AND retired_at IS NULL`, saccoID, row["origin"], stages, string(src), extArg, importedBy, row["destination"])
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO routes (sacco_id,origin,destination,stages,source,external_id,imported_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7)`, saccoID, row["origin"], row["destination"], stages, string(src), extArg, importedBy)
		return err
	case Vehicles:
		plate := NormalizePlate(row["plate"])
		cap := row["capacity_kg"]
		if update {
			_, err := tx.Exec(ctx, `UPDATE vehicles SET capacity_kg=$3, source=$4, external_id=COALESCE($5,external_id), imported_at=now(), imported_by=$6
				WHERE sacco_id=$1 AND plate=$2 AND retired_at IS NULL`, saccoID, plate, cap, string(src), extArg, importedBy)
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO vehicles (sacco_id,plate,capacity_kg,source,external_id,imported_by) VALUES ($1,$2,$3,$4,$5,$6)`, saccoID, plate, cap, string(src), extArg, importedBy)
		return err
	case Staff:
		_, err := upsertUser(ctx, tx, saccoID, actorID, src, d, row, extArg, importedBy, update)
		return err
	case Crew:
		uid, err := upsertUser(ctx, tx, saccoID, actorID, src, d, row, extArg, importedBy, update)
		if err != nil {
			return err
		}
		// crew_members links the person to this SACCO with their own external id.
		if row["external_id"] == "" {
			return nil
		}
		var crewExt any = row["external_id"]
		_, err = tx.Exec(ctx, `INSERT INTO crew_members (sacco_id,user_id,name,source,external_id,imported_by)
			VALUES ($1,$2,$3,$4,$5,$6)
			ON CONFLICT DO NOTHING`, saccoID, uid, row["name"], string(src), crewExt, importedBy)
		return err
	case Rates:
		fee := row["fee"]
		if update {
			_, err := tx.Exec(ctx, `UPDATE price_rates SET fee=$3, source=$4, external_id=COALESCE($5,external_id), imported_at=now(), imported_by=$6
				WHERE sacco_id=$1 AND destination=$2 AND size_class=$7 AND retired_at IS NULL`, saccoID, row["destination"], fee, string(src), extArg, importedBy, row["size_class"])
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO price_rates (sacco_id,destination,size_class,fee,source,external_id,imported_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`, saccoID, row["destination"], row["size_class"], fee, string(src), extArg, importedBy)
		return err
	}
	return fmt.Errorf("unsupported domain %s", d)
}

// upsertUser creates or re-points a person and their belonging: the person is
// global (one row per phone), the belonging is per SACCO and carries the role
// (D17). Writes go through the import_person door, where authorisation lives;
// tech_admin is never importable. Returns the global user id for crew_members.
func upsertUser(ctx context.Context, tx db.Tx, saccoID, actorID int64, src Source,
	d Domain, row Row, extArg, importedBy any, update bool) (int64, error) {
	var userID int64
	err := tx.QueryRow(ctx,
		`SELECT import_person($1::text,$2::text,$3::bigint,$4::text,$5::text,$6::text,$7::bigint,$8::boolean)`,
		row["phone"], row["name"], saccoID, importRole(d, row), string(src), extArg, importedBy, update,
	).Scan(&userID)
	return userID, err
}

// importRole resolves the role a row assigns. A blank cell falls back to the domain
// default, and validator, diff and write share this one rule. crew → vehicle_crew;
// staff → customer, the conservative reading: a blank cell grants no authority.
func importRole(d Domain, r Row) string {
	if role := strings.TrimSpace(r["role"]); role != "" {
		return role
	}
	if d == Crew {
		return "vehicle_crew"
	}
	return "customer"
}
