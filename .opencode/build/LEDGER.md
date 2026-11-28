# Flash-Build Ledger

One row per job packet. Updated by the parent (Max) after diff review.
Framework: `~/.opencode/plan/flash-build-framework.md` · Plan: `~/.opencode/plan/rn-client-plan.md`

| Packet | Screen | Model | Fix loops | Gates | Review | Status |
|---|---|---|---|---|---|---|
| S07 | rates | hy4-flash | 1 | tsc clean, jest 3/3 | conformant | done |
| S08 | notifications inbox | hy4-flash | 0 (prepared) | jest 5/5 | conformant | done |
| S09 | loyalty | hy4-flash | 0 (prepared) | jest 4/4 | conformant | done |
| P00 | useTracking hook (probe) | hy4-flash | 0 | tsc clean | conformant | done |
| S10 | complaints (new/list/detail) | hy4-flash | 0 | jest 3/3 | conformant | done |
| S11 | CRM (home/customer/tiers) | hy4-flash | 0 | jest 4/4 | conformant | done |
| S12 | analytics | hy4-flash | 0 | jest 2/2 | conformant | done |
| S13 | loss report | hy4-flash | 0 | jest 2/2 | conformant | done |
| S14 | registry admin (overview/import/conflicts/history) | hy4-flash | 0 (test dup-text fix by parent) | jest 7/7 | conformant | done |

## Registry phase (18 Nov)
S14 landed 6 files conformant (useRegistry hook + 4 screens + 7 tests). Parent added
the shared `SelectField` primitive (Paper Menu, theme-aware), wired route picker into
the register screen and vehicle picker into the dispatched custody form (both fall back
to manual entry when the mirror is empty), and added the Registry nav tab for
ops_manager/tech_admin. One test-only fix: `getByText` → `getAllByText` for a SHA256
shown on two mock rows. Total client suite: 13 suites, 44 tests pass; tsc clean;
engine node tests 2/2; web export OK.

## Bulk result (17 Nov)
All 4 bulk packets landed conformant. HY4 generated correct screens + tests on
first write; the only fixes were in TEST code (parent): RNTL v14 + React 19
requires `await fireEvent.*` everywhere (un-awaited calls cause overlapping
act() and unflushed controlled-input state). Total client suite: 12 suites,
37 tests pass; tsc clean; engine node tests 2/2; web export 26 bundles.
Cost: whole client bulk UI built on hy4-flash (~$0.035/$0.1405 per M tokens).

## Qualification result (17 Nov)
PASS — HY4 conformant on 3/3. Harness limits fixed: edit pattern `*client*`, and
subagents are write-only (no shell) so the parent runs all gates. Proceed with bulk.

## Qualification rule (kept for reference)
≥2 of 3 pilot packets clean within ≤2 self-fix loops AND pattern-conformant → HY4 for bulk.
Otherwise switch `.opencode/agents/flash-builder.md` model line to `openrouter/qwen/qwen3.6-flash` and re-qualify once.
