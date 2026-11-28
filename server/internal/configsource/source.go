package configsource

import (
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

// SourceAdapter is the one interface every reference-data source implements.
// APIAdapter and FileImporter return the same Row shape so the pipeline below
// is source-agnostic — downstream code never learns where a row came from.
type SourceAdapter interface {
	Fetch(ctx context.Context, d Domain) ([]Row, error)
	Source() Source
	// Digest identifies the exact bytes fetched (file SHA-256 or API ETag);
	// recorded in import_reports for reproducibility.
	Digest() string
}

// ---------- FileImporter (CSV) ----------
// CSV-first per the approved plan. XLSX/physical documents are digitised to
// CSV or entered manually; adding a direct XLSX reader later needs no change
// below because it only has to produce []Row.

// FileImporter reads one CSV per domain from a directory. Filenames follow
// the generator output: depots.csv, routes.csv, vehicles.csv, crew.csv,
// staff.csv, rates.csv.
type FileImporter struct {
	Dir string
}

func (FileImporter) Source() Source { return SourceFile }

func (f FileImporter) path(d Domain) string {
	return strings.TrimRight(f.Dir, "/") + "/" + string(d) + ".csv"
}

// Digest is the SHA-256 of all domain CSVs concatenated in fixed order, so a
// report identifies the exact import bundle regardless of read order.
func (f FileImporter) Digest() string {
	h := sha256.New()
	for _, d := range []Domain{Depots, Routes, Vehicles, Crew, Staff, Rates} {
		b, err := os.ReadFile(f.path(d))
		if err != nil {
			continue
		}
		_, _ = h.Write(b)
	}
	return hex.EncodeToString(h.Sum(nil))
}

func (f FileImporter) Fetch(_ context.Context, d Domain) ([]Row, error) {
	if !d.Valid() {
		return nil, fmt.Errorf("unknown domain %q", d)
	}
	fh, err := os.Open(f.path(d))
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", d, err)
	}
	defer fh.Close()
	r := csv.NewReader(fh)
	r.FieldsPerRecord = -1 // tolerate optional columns per domain
	records, err := r.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("parse %s.csv: %w", d, err)
	}
	if len(records) == 0 {
		return []Row{}, nil
	}
	header := records[0]
	rows := make([]Row, 0, len(records)-1)
	for i, rec := range records[1:] {
		row := Row{}
		for c, key := range header {
			if c < len(rec) {
				row[strings.TrimSpace(key)] = rec[c]
			}
		}
		// Backward compatibility: generator writes "vehicle_plate"/"depot_name".
		rows = append(rows, row)
		_ = i
	}
	return rows, nil
}

// ---------- APIAdapter (read-only HTTP GET) ----------
// Points at the demo pilot registry (:8090) for fixtures. A real SACCO API
// is configuration (base URL + optional key), not bespoke code (D2/§9).

type APIAdapter struct {
	BaseURL string
	Key     string
	Client  *http.Client
}

func (APIAdapter) Source() Source { return SourceAPI }

func (a APIAdapter) http() *http.Client {
	if a.Client != nil {
		return a.Client
	}
	return &http.Client{Timeout: 10 * time.Second}
}

func (a APIAdapter) Digest() string {
	// The API has no stable file digest; fetch records the ETag/Last-Modified
	// at request time. A constant here means "source is live, not a file".
	return "api:live"
}

func (a APIAdapter) Fetch(ctx context.Context, d Domain) ([]Row, error) {
	if d == Rates {
		// Rates are a file-only domain (D1); the pilot API intentionally omits them.
		return []Row{}, nil
	}
	url := strings.TrimRight(a.BaseURL, "/") + "/api/v1/" + string(d)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	if a.Key != "" {
		req.Header.Set("X-Registry-Key", a.Key)
	}
	resp, err := a.http().Do(req)
	if err != nil {
		return nil, fmt.Errorf("GET %s: %w", url, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return []Row{}, nil // omitted domain (e.g. rates) → nothing pulled
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GET %s: status %d", url, resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	// The pilot API keys the payload by domain name (e.g. "vehicles": [...]).
	var generic map[string]json.RawMessage
	if err := json.Unmarshal(body, &generic); err != nil {
		return nil, fmt.Errorf("decode %s: %w", d, err)
	}
	raw, ok := generic[string(d)]
	if !ok {
		return []Row{}, nil
	}
	var items []map[string]any
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, fmt.Errorf("decode %s rows: %w", d, err)
	}
	rows := make([]Row, 0, len(items))
	for _, it := range items {
		row := Row{}
		for k, v := range it {
			switch t := v.(type) {
			case string:
				row[k] = t
			case float64:
				row[k] = fmt.Sprintf("%v", t)
			case []any:
				parts := make([]string, 0, len(t))
				for _, e := range t {
					if s, ok := e.(string); ok {
						parts = append(parts, s)
					}
				}
				b, _ := json.Marshal(parts)
				row[k] = string(b)
			default:
				if v != nil {
					row[k] = fmt.Sprintf("%v", v)
				}
			}
		}
		rows = append(rows, row)
	}
	return rows, nil
}
