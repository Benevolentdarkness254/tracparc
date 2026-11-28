-- Sprint 3: complaint ticketing + CRM/loyalty (guide §6.11 open item 5).
-- The tables complaints / loyalty_accounts / loyalty_entries already exist
-- (000001). This migration adds the workflow columns the ticketing screens
-- need, makes the loyalty ledger append-only, and introduces a per-SACCO
-- tier configuration table following the D2 config conventions (source /
-- external_id / imported_* / retired_at; retire, never delete).

-- ---------- Complaint ticketing ----------
-- The base table carried only status + resolution. A ticket needs the
-- customer's issue and description, the staff response (distinct from the
-- final resolution), and timestamps for the workflow + resolution-time
-- analytics. issue_type is the closed set the client offers.
ALTER TABLE complaints
    ADD COLUMN issue_type  text NOT NULL DEFAULT 'other'
        CHECK (issue_type IN ('lost','delayed','damaged','wrong_recipient','other')),
    ADD COLUMN description text NOT NULL DEFAULT '',
    ADD COLUMN response    text,
    ADD COLUMN updated_at  timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN closed_at   timestamptz;

-- A complaint is evidence of a dispute against the custody record; it is
-- progressed (open -> assigned -> responded -> closed), never erased. The
-- app role may UPDATE the workflow but must not DELETE a ticket.
REVOKE DELETE ON complaints FROM PUBLIC;
REVOKE DELETE ON complaints FROM tracparc_app;

CREATE INDEX complaints_queue_idx   ON complaints (sacco_id, status, created_at);
CREATE INDEX complaints_parcel_idx  ON complaints (parcel_id);

-- ---------- CRM / loyalty ----------
-- The ledger is append-only: points are earned/spent by INSERTing a delta
-- with a reason, never by editing a past entry. loyalty_accounts.points is
-- the running aggregate the API maintains alongside each entry; the ledger
-- is the evidence. The app role gets INSERT + SELECT only.
REVOKE UPDATE, DELETE ON loyalty_entries FROM PUBLIC;
REVOKE UPDATE, DELETE ON loyalty_entries FROM tracparc_app;

CREATE INDEX loyalty_entries_account_idx ON loyalty_entries (account_id, created_at, id);

-- Tier configuration: delivered-parcel thresholds + discount per tier.
-- Mirrors price_rates (D2): one ACTIVE row per (sacco_id, tier); older rows
-- are retired, not deleted, so a discount change leaves a trace. When a
-- SACCO has no active rows the API falls back to built-in defaults
-- (standard 0 / silver 10 / gold 30 delivered parcels; 0% / 5% / 10%).
CREATE TABLE loyalty_tiers (
                               id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                               sacco_id     bigint NOT NULL REFERENCES saccos(id),
                               tier         text NOT NULL CHECK (tier IN ('standard','silver','gold')),
                               min_parcels  int NOT NULL CHECK (min_parcels >= 0),
                               discount_pct numeric(5,2) NOT NULL CHECK (discount_pct >= 0 AND discount_pct <= 100),
                               source       text NOT NULL CHECK (source IN ('api','file','manual')),
                               external_id  text,
                               imported_at  timestamptz NOT NULL DEFAULT now(),
                               imported_by  bigint REFERENCES users(id),
                               retired_at   timestamptz
);

CREATE UNIQUE INDEX loyalty_tiers_active_uq
    ON loyalty_tiers (sacco_id, tier) WHERE retired_at IS NULL;
CREATE UNIQUE INDEX loyalty_tiers_external_uq
    ON loyalty_tiers (sacco_id, source, external_id) WHERE external_id IS NOT NULL;

ALTER TABLE loyalty_tiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON loyalty_tiers FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());

-- Config rows are retired, never deleted: no DELETE grant. The 000001
-- "ALL TABLES" grant predates this table, so grant explicitly here.
GRANT SELECT, INSERT, UPDATE ON loyalty_tiers TO tracparc_app;
-- New identity sequence: 000001's ALL SEQUENCES grant only covered the
-- sequences that existed then (same fix as 000004 / 000005).
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;
