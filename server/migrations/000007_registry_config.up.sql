-- Sprint 1 (ANCHOR §13 module ii, D2): reference-data provenance for people,
-- plus the audit trail that makes every import reproducible and reviewable.
--
-- 1. users gains the D2 provenance columns the config tables already carry.
--    Crew/staff arrive from the SACCO registry by phone (the dedupe key), so
--    we must record where a person row came from and anchor re-imports to the
--    SACCO's external id. Retire, never delete: custody_events.actor_id and
--    crew_members.user_id reference people, so deleting one would rewrite
--    physical history.
ALTER TABLE users
    ADD COLUMN source       text NOT NULL DEFAULT 'manual'
        CHECK (source IN ('api','file','manual')),
    ADD COLUMN external_id  text,
    ADD COLUMN imported_at  timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN imported_by  bigint REFERENCES users(id),
    ADD COLUMN retired_at   timestamptz;

-- One ACTIVE person per (sacco, source, external_id) so re-import reconciles
-- instead of duplicating. Partial index: retired rows are free to reuse the
-- key (D2 retire-never-delete).
CREATE UNIQUE INDEX users_external_uq
    ON users (sacco_id, source, external_id) WHERE external_id IS NOT NULL;

-- 2. import_reports — one append-only row per import attempt (dry-run or
--    apply), recording the source, the exact file + its digest, row counts,
--    outcome and actor. This is the evidence the guide §6 import flow asks
--    for: "parse -> validate -> dry-run diff -> one-tx apply -> store report".
--    No UPDATE/DELETE grant: an audit record is immutable.
CREATE TABLE import_reports (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sacco_id      bigint NOT NULL REFERENCES saccos(id),
    domain        text NOT NULL CHECK (domain IN ('depots','routes','vehicles','crew','staff','rates')),
    source        text NOT NULL CHECK (source IN ('api','file','manual')),
    file_name     text,
    file_sha256   text,
    outcome       text NOT NULL CHECK (outcome IN ('dry_run','applied','conflict','failed')),
    counts        jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- structured diff: {"new":n,"updated":n,"conflict":n,"unchanged":n}
    notes         text,
    actor_id      bigint REFERENCES users(id),
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX import_reports_sacco_idx ON import_reports (sacco_id, domain, created_at DESC);

ALTER TABLE import_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON import_reports FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());
GRANT SELECT, INSERT ON import_reports TO tracparc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;

-- 3. domain_config — per-SACCO, per-domain declaration of HOW reference data
--    arrives (D1: mode chosen per domain, not per SACCO) and when it was last
--    refreshed, so the client can badge the source and show a staleness
--    warning. Rows are updated in place (mode/last_import_at are current
--    state, not history — the history lives in import_reports).
CREATE TABLE domain_config (
    sacco_id         bigint NOT NULL REFERENCES saccos(id),
    domain           text NOT NULL CHECK (domain IN ('depots','routes','vehicles','crew','staff','rates')),
    mode             text NOT NULL CHECK (mode IN ('api','file','manual')),
    stale_after_secs bigint NOT NULL DEFAULT 86400 CHECK (stale_after_secs > 0),
    last_import_at   timestamptz,
    last_source      text CHECK (last_source IN ('api','file','manual')),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (sacco_id, domain)
);
ALTER TABLE domain_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON domain_config FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());
GRANT SELECT, INSERT, UPDATE ON domain_config TO tracparc_app;
