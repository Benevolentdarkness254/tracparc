// Command pilot-registry is a fictional SACCO registry API used only to demo
// TracPrac's read-only APIAdapter. It serves the DELIBERATELY PARTIAL and
// slightly stale api/partial.json slice. It has no database and no writes.
//
// It is NOT part of the TracPrac server binary — it stands in for an external
// SACCO system so we can prove: (1) read-only pull with zero write-back,
// (2) an incomplete API can be topped up by file/manual sources, (3) stale
// API values produce real dry-run updates, and (4) stopping it triggers the
// client's visible staleness banner while dispatch continues from last-good
// imports.
package main

import (
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"os"
	"time"
)

type registry struct {
	Sacco       string            `json:"sacco"`
	SourceSystem string           `json:"source_system"`
	Partial     bool              `json:"partial"`
	Note        string            `json:"note"`
	Depots      []json.RawMessage `json:"depots"`
	Routes      []json.RawMessage `json:"routes"`
	Vehicles    []json.RawMessage `json:"vehicles"`
	Crew        []json.RawMessage `json:"crew"`
}

var (
	reg    registry
	key    string
	loaded time.Time
)

func main() {
	file := flag.String("data", "partial.json", "path to api/partial.json")
	addr := flag.String("addr", ":8090", "listen address")
	wantKey := flag.String("key", "", "optional required X-Registry-Key header (simulates adapter credentials)")
	flag.Parse()

	b, err := os.ReadFile(*file)
	if err != nil {
		log.Fatalf("read registry data %s: %v", *file, err)
	}
	if err := json.Unmarshal(b, &reg); err != nil {
		log.Fatalf("parse registry data: %v", err)
	}
	key = *wantKey
	loaded = time.Now().UTC()

	mux := http.NewServeMux()
	// Each domain is a read-only collection GET. Rates are intentionally absent
	// (a file-only domain per ANCHOR D1) — requesting them yields 404.
	for _, domain := range []string{"depots", "routes", "vehicles", "crew", "staff"} {
		d := domain
		mux.HandleFunc("/api/v1/"+d, serveDomain(d))
	}
	mux.HandleFunc("/api/v1/meta", serveMeta)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusNotFound, map[string]string{
			"error": "unknown endpoint; try /api/v1/{depots,routes,vehicles,crew,staff,meta}",
		})
	})

	srv := &http.Server{
		Addr:              *addr,
		Handler:           logRequests(mux),
		ReadHeaderTimeout: 5 * time.Second,
	}
	log.Printf("fictional pilot registry listening on %s (data=%s partial=%v key=%t)",
		*addr, *file, reg.Partial, key != "")
	log.Fatal(srv.ListenAndServe())
}

func serveDomain(domain string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "read-only registry: GET only"})
			return
		}
		if !authorized(r) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid X-Registry-Key"})
			return
		}
		rows := reg.rows(domain)
		if rows == nil { // staff/rates map to a real domain or are absent
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "domain not published by this registry"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"sacco":        reg.Sacco,
			"partial":      reg.Partial,
			"generated_at": loaded.Format(time.RFC3339),
			domain:         rows,
		})
	}
}

func serveMeta(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "read-only registry: GET only"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"sacco":        reg.Sacco,
		"source_system": reg.SourceSystem,
		"partial":      reg.Partial,
		"note":         reg.Note,
		"loaded_at":    loaded.Format(time.RFC3339),
		"counts": map[string]int{
			"depots": len(reg.Depots), "routes": len(reg.Routes),
			"vehicles": len(reg.Vehicles), "crew": len(reg.Crew),
		},
		"published_domains": []string{"depots", "routes", "vehicles", "crew", "staff"},
	})
}

// rows maps an endpoint name to the underlying slice. "staff" is the crew
// identity view (same people, role + phone) — a SACCO registry would publish
// both a crew-assignment list and a staff identity list.
func (g registry) rows(domain string) []json.RawMessage {
	switch domain {
	case "depots":
		return g.Depots
	case "routes":
		return g.Routes
	case "vehicles":
		return g.Vehicles
	case "crew", "staff":
		return g.Crew
	default:
		return nil
	}
}

func authorized(r *http.Request) bool {
	if key == "" {
		return true
	}
	return r.Header.Get("X-Registry-Key") == key
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s %s", r.Method, r.URL.Path, time.Since(start).Round(time.Millisecond))
	})
}
