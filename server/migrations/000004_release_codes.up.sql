-- ============================================================
-- TracPrac — 000004_release_codes.up.sql
-- ============================================================
-- The ownership check at pickup (ANCHOR §8): a single-use code the
-- recipient surrenders at release. Same storage rule as otp_codes — only
-- the hash. This table is deliberately NOT append-only: consuming a code
-- (setting consumed_at) is its whole purpose. The evidence of who released
-- what remains custody_events, and nothing here can alter that.
CREATE TABLE release_codes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sacco_id    bigint NOT NULL,
  parcel_id   bigint NOT NULL,
  code_hash   text NOT NULL,
  issued_at   timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  consumed_by bigint REFERENCES users(id),
  FOREIGN KEY (parcel_id, sacco_id) REFERENCES parcels (id, sacco_id)
);

-- At most one UNCONSUMED code per parcel.
CREATE UNIQUE INDEX release_codes_active_uq
  ON release_codes (parcel_id) WHERE consumed_at IS NULL;

-- Tenant isolation like every tenant table (§1.6). The policy comes after
-- the function it calls — the §1.6 ordering rule still applies here.
ALTER TABLE release_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON release_codes FOR ALL
  USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());

-- No DELETE grant: consumed codes are tiny and are evidence of issuance.
GRANT SELECT, INSERT, UPDATE ON release_codes TO tracparc_app;

-- 000001's GRANT ... ON ALL SEQUENCES only covered sequences existing at
-- that point; this table's identity sequence is new and needs the grant
-- too, or every app-role INSERT fails with "permission denied for
-- sequence". Re-granting ALL SEQUENCES is idempotent and future-proof
-- within this migration.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;