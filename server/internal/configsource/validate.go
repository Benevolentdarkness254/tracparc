package configsource

import (
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

func jsonUnmarshalStages(s string, out *[]string) error { return json.Unmarshal([]byte(s), out) }

// Validation gates are IDENTICAL for every source (spec §4). A bad row is
// reported with its 1-based position so the tech admin can fix the file; no
// partial apply is ever attempted when any row fails.

var (
	e164KE  = regexp.MustCompile(`^\+254[17][0-9]{8}$`)
	plateRe = regexp.MustCompile(`^[A-Z]{2,3}[ -]?[0-9]{3}[A-Z]?$`)
	sizeRe  = regexp.MustCompile(`^(small|medium|large)$`)
	// importRoleRe is the set of roles a reference-data source may assign to
	// a person at a SACCO.
	//
	// tech_admin is deliberately absent: TracPrac's own staff serve every
	// SACCO and are provisioned by the platform, never by a SACCO's roster
	// file — an importable tech_admin would be a privilege-escalation path
	// through a CSV (D17).
	//
	// sender and recipient are absent too: they are per-parcel DERIVED
	// labels, not roles a person holds (D17).
	importRoleRe = regexp.MustCompile(`^(customer|depot_handler|vehicle_crew|parcel_ops_manager|observer)$`)
)

// plateParts splits a Kenyan registration into prefix / digits / suffix. The
// canonical form is PREFIX + one space + digits + suffix (e.g. "KDA 123A"),
// matching the seed data. The separator is optional in the source, so this
// regex is what makes "kda123a", "KDA-123-A" and "KDA 123A" the same key.
var plateParts = regexp.MustCompile(`^([A-Z]{2,3})[ -]?([0-9]{3})[ -]?([A-Z]?)$`)

// NormalizePlate canonicalises a registration to the dedupe key for vehicles
// (spec §5). Without the structural split, "kda123a" would stay "KDA123A" and
// fail to dedupe against the existing "KDA 123A" — a silent duplicate.
func NormalizePlate(p string) string {
	s := strings.ToUpper(strings.TrimSpace(p))
	s = strings.Join(strings.Fields(s), " ")
	if m := plateParts.FindStringSubmatch(s); m != nil {
		return m[1] + " " + m[2] + m[3]
	}
	return s
}

// ValidateRow checks one row against the gates for its domain. Returns a
// human-readable error or nil.
func ValidateRow(d Domain, r Row) error {
	switch d {
	case Depots:
		if strings.TrimSpace(r["name"]) == "" {
			return fmt.Errorf("depot name required")
		}
	case Routes:
		if strings.TrimSpace(r["origin"]) == "" || strings.TrimSpace(r["destination"]) == "" {
			return fmt.Errorf("route origin and destination required")
		}
		if strings.EqualFold(strings.TrimSpace(r["origin"]), strings.TrimSpace(r["destination"])) {
			return fmt.Errorf("route origin and destination must differ")
		}
		stages := ParseStages(r["stages"])
		if len(stages) < 2 {
			return fmt.Errorf("route needs at least 2 ordered stages")
		}
	case Vehicles:
		if !plateRe.MatchString(NormalizePlate(r["plate"])) {
			return fmt.Errorf("invalid plate %q", r["plate"])
		}
		if _, err := strconv.Atoi(r["capacity_kg"]); err != nil {
			return fmt.Errorf("capacity_kg must be a number")
		}
	case Crew, Staff:
		if !e164KE.MatchString(r["phone"]) {
			return fmt.Errorf("phone %q must be E.164 Kenya (+254…)", r["phone"])
		}
		if strings.TrimSpace(r["name"]) == "" {
			return fmt.Errorf("name required")
		}
		// The role is optional — a blank cell takes the domain default (see
		// importRole) — but a role that IS named must be one a source may
		// assign.
		if role := strings.TrimSpace(r["role"]); role != "" && !importRoleRe.MatchString(role) {
			return fmt.Errorf("unknown role %q", role)
		}
	case Rates:
		if strings.TrimSpace(r["destination"]) == "" {
			return fmt.Errorf("rate destination required")
		}
		if !sizeRe.MatchString(r["size_class"]) {
			return fmt.Errorf("size_class must be small/medium/large")
		}
		fee, err := strconv.ParseFloat(r["fee"], 64)
		if err != nil || fee <= 0 {
			return fmt.Errorf("fee must be a positive number")
		}
	default:
		return fmt.Errorf("unknown domain %q", d)
	}
	return nil
}

// ValidateAll validates a whole batch; on the first bad row it returns the
// 1-based position and error so the operator can fix the source file.
func ValidateAll(d Domain, rows []Row) error {
	for i, r := range rows {
		if err := ValidateRow(d, r); err != nil {
			return Validationf("row %d: %s", i+1, err)
		}
	}
	if d == Vehicles {
		// Duplicate plates within one batch are a conflict, not a silent overwrite.
		seen := map[string]bool{}
		for i, r := range rows {
			k := NormalizePlate(r["plate"])
			if seen[k] {
				return Validationf("row %d: duplicate plate %q in batch", i+1, k)
			}
			seen[k] = true
		}
	}
	if d == Rates {
		// D1 completeness: every destination needs all three size cells.
		cells := map[string]map[string]bool{}
		for _, r := range rows {
			dest := strings.TrimSpace(r["destination"])
			if cells[dest] == nil {
				cells[dest] = map[string]bool{}
			}
			cells[dest][r["size_class"]] = true
		}
		for dest, have := range cells {
			for _, size := range []string{"small", "medium", "large"} {
				if !have[size] {
					return Validationf("rate grid incomplete: %s missing %s", dest, size)
				}
			}
		}
	}
	return nil
}

// ParseStages reads a JSON array string or a pipe-separated stage list into an
// ordered slice. Both file and API sources emit JSON; manual entry may use "|".
func ParseStages(s string) []string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	if strings.HasPrefix(s, "[") {
		var out []string
		if err := jsonUnmarshalStages(s, &out); err == nil {
			return out
		}
		return nil
	}
	parts := strings.Split(s, "|")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// naturalKey is the D2 dedupe key for a domain (spec §5).
func naturalKey(d Domain, r Row) string {
	switch d {
	case Vehicles:
		return "plate:" + NormalizePlate(r["plate"])
	case Crew, Staff:
		return "phone:" + r["phone"]
	case Depots:
		return "name:" + strings.ToLower(strings.TrimSpace(r["name"]))
	case Routes:
		return "route:" + strings.TrimSpace(r["origin"]) + "->" + strings.TrimSpace(r["destination"])
	case Rates:
		return "rate:" + strings.TrimSpace(r["destination"]) + ":" + r["size_class"]
	}
	return ""
}

// sortedKeys gives deterministic diff ordering for reproducible reports.
func sortedKeys(m map[string]Row) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
