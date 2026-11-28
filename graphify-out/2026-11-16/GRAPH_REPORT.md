# Graph Report - tracparc  (2026-11-16)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 118 nodes · 186 edges · 10 communities (9 shown, 1 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 8 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `15687c13`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- main.go
- sync.test.ts
- ingest.go
- outbox.ts
- db.go
- auth.go
- state_test.go
- AGENTS.md — TracPrac development home
- TracPrac — development home
- tracpac/server

## God Nodes (most connected - your core abstractions)
1. `Pool` - 12 edges
2. `Ingest()` - 10 edges
3. `WithTx()` - 8 edges
4. `main()` - 7 edges
5. `postParcel()` - 7 edges
6. `getParcel()` - 6 edges
7. `identityOf()` - 6 edges
8. `postEvents()` - 6 edges
9. `Connect()` - 5 edges
10. `AGENTS.md — TracPrac development home` - 5 edges

## Surprising Connections (you probably didn't know these)
- `Ingest()` --calls--> `Allowed()`  [INFERRED]
  server/internal/custody/ingest.go → server/internal/custody/state.go
- `Ingest()` --calls--> `Known()`  [INFERRED]
  server/internal/custody/ingest.go → server/internal/custody/state.go
- `getParcel()` --references--> `Pool`  [EXTRACTED]
  server/cmd/tracparc/main.go → server/internal/db/db.go
- `postEvents()` --references--> `Pool`  [EXTRACTED]
  server/cmd/tracparc/main.go → server/internal/db/db.go
- `postParcel()` --references--> `Pool`  [EXTRACTED]
  server/cmd/tracparc/main.go → server/internal/db/db.go

## Import Cycles
- None detected.

## Communities (10 total, 1 thin omitted)

### Community 0 - "main.go"
Cohesion: 0.15
Nodes (12): Config, authenticate(), getParcel(), identityOf(), main(), newParcelCode(), newUUID(), postEvents() (+4 more)

### Community 1 - "sync.test.ts"
Cohesion: 0.11
Nodes (13): after, bad, before, db, f, flaky, m, mystery (+5 more)

### Community 2 - "ingest.go"
Cohesion: 0.17
Nodes (6): Event, IllegalTransition, Result, Ingest(), roleMay(), Known()

### Community 3 - "outbox.ts"
Cohesion: 0.14
Nodes (12): backoffAfter(), capture(), CaptureInput, drain(), DrainOptions, openDatabase(), OutboxRow, OutboxStatus (+4 more)

### Community 4 - "db.go"
Cohesion: 0.22
Nodes (4): Connect(), Pool, InTx(), WithTx()

### Community 5 - "auth.go"
Cohesion: 0.22
Nodes (5): RequestOtp(), Hash(), NewCode(), NewRefreshToken(), ParseAccess()

### Community 6 - "state_test.go"
Cohesion: 0.32
Nodes (5): Allowed(), StatusOf(), TestAllowed(), TestIllegalTransitionMessage(), TestStatusOf()

### Community 7 - "AGENTS.md — TracPrac development home"
Cohesion: 0.33
Nodes (5): AGENTS.md — TracPrac development home, Conventions, Non-negotiables (from the proposal — do not change silently), Ownership rule (this is what keeps the two homes honest), Stack

### Community 8 - "TracPrac — development home"
Cohesion: 0.50
Nodes (3): First commands, Layout, TracPrac — development home

## Knowledge Gaps
- **1 isolated node(s):** `tracpac/server`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 55 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Pool` connect `db.go` to `main.go`, `ingest.go`, `auth.go`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `Ingest()` (e.g. with `Allowed()` and `Known()`) actually correct?**
  _`Ingest()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `tracpac/server` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `sync.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Why does `Ingest()` connect `ingest.go` to `main.go`, `db.go`, `state_test.go`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `outbox.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._
- **Why does `WithTx()` connect `db.go` to `main.go`, `ingest.go`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._