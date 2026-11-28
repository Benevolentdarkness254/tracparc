# Umoja Shuttle — fictional pilot SACCO registry

A reproducible, deliberately imperfect registry for the fictitious pilot SACCO
**Umoja Shuttle** (sacco 1 in the seed data). Its only job is to exercise
TracPrac's read-only SACCO integration: an API that is **partial and slightly
stale**, and a workbook that is the **complete** record. Nothing here writes to
a SACCO system — the integration is read-only by design (ANCHOR §7).

This is a **demo fixture**, not product code. It lives in `demo/` so it never
ships in the API binary.

## Layout

```
demo/pilot-registry/
├── registry.json          # SINGLE source of truth (full superset)
├── generate.py            # regenerates every artifact from registry.json
├── registry.xlsx          # full registry: 6 sheets (Depots/Routes/Vehicles/Crew/Staff/Rates)
├── csv/                   # per-sheet CSV exports (CSV-first import; XLSX later)
│   ├── depots.csv  routes.csv  vehicles.csv  crew.csv  staff.csv  rates.csv
│   └── demo-conflict-crew.csv  # optional: triggers the review queue on demand
└── api/
    ├── main.go            # read-only registry API (:8090), stdlib only
    ├── go.mod
    └── partial.json       # generated partial/stale slice the API serves
```

Regenerate everything after editing `registry.json`:

```sh
cd demo/pilot-registry
python3 generate.py          # needs openpyxl: pip install --break-system-packages openpyxl
```

Run the registry API:

```sh
cd demo/pilot-registry/api
go run . -addr :8090                       # or: -key secret123 to require X-Registry-Key
```

## The two sources (and why they differ)

| | API (`api/partial.json`, :8090) | Workbook (`registry.xlsx` + `csv/`) |
|---|---|---|
| Depots | 2 of 4 | 4 (full) |
| Routes | 2 of 4 (incl. the seed Nairobi→Kisumu route) | 4 (full) |
| Vehicles | 3 of 6 | 6 (full) |
| Crew / staff | 4 of 8 | 8 (full) |
| Rates | **absent** (file-only domain, D1) | complete 4×3 grid |
| Freshness | deliberately stale in 2 rows | current |

Deliberate stale rows (so a dry-run shows real *updates*, not just inserts):

- `VEH-001` (KDA 123A): API `capacity_kg=800`, workbook `900`.
- `CRE-004` (Peter Omondi): API `phone=+254710000099`, workbook `+254710000004`.

`external_id` values (`DEP-*`, `RTE-*`, `VEH-*`, `CRE-*`, `RATE-*`) are **stable
across both sources** — that is the anchor the importer reconciles on. The
optional `csv/demo-conflict-crew.csv` adds `CRE-009` reusing Joseph Kimani's
phone under a new external_id: a phone-dedupe **collision** that must land in the
review queue, never a silent merge (spec §5).

## Demo scenarios

These map to `docs/technical/sacco-config-import.md` and ANCHOR §6/§9/D1–D2.

### 1. API pull → partial mirror, badged `source=api`
Point `APIAdapter` at `http://localhost:8090` (optional `X-Registry-Key`). Pull
each domain. The mirror fills only what the API exposes (2 depots, 2 routes,
3 vehicles, 4 crew) and every row carries `source='api'` + its `external_id`.
Rates stay empty — the API has no rates endpoint, demonstrating a
**file-only domain**. `GET /api/v1/meta` reports `partial:true` and the counts,
so the tech-admin screen can show coverage at a glance.

### 2. Workbook/CSV import → dry-run → review queue → one transaction → audit report
Import `csv/*.csv` (or the workbook sheets). Because `external_id`s match, the
dry-run diff reports roughly **"N new · 2 updated · 0 conflict"** — the two
updates are the deliberately stale API rows above. Import
`csv/demo-conflict-crew.csv` to add a **conflict** and watch it route to the
review queue ("existing CRE-001 vs incoming CRE-009", with custody-history
count) instead of merging. Applying writes all rows in **one transaction** and
stores an import report with the file's **SHA-256**, row counts, actor and
timestamp. Rates fill the grid; incomplete cells block activation (D1).

### 3. Stop the API → dispatch continues, staleness is visible
Kill the `:8090` process. TracPrac keeps building manifests and dispatching from
the **last good import** — the mirror is authoritative at runtime (spec §7) —
but the tech-admin domain screen shows the last-successful-import age and a
**staleness warning** past the configured threshold. There is no write-back and
no data loss; the warning is the signal to re-import.

### 4. Excel-only onboarding (no SACCO system)
Start from scratch with **only** `registry.xlsx` (+ manual entry where a paper
record has no digital row). Onboard the SACCO and dispatch end to end in under
one working day — the §11 acceptance criterion and the product differentiator
(no bespoke development per SACCO).

## Notes

- The API is intentionally **read-only**: any non-GET returns `405`, there are
  no write endpoints, and it holds no database.
- `registry.json` is the only file you should edit by hand; regenerate the rest.
- This SACCO is fictional. Phone numbers use the reserved-test `+254710...`
  range except where they match the seeded demo users.
