-- ============================================================
-- TracPrac — 000012_issue_reports.up.sql
-- ============================================================
-- Technical issue reports: "the app is broken", "sync/network problem",
-- "the data shown is wrong". A signed-in user tells the technical team that
-- something is wrong; the technical administrators and the parcel operations
-- manager read the queue.
--
-- An issue report is NOT a custody record. It never enters the parcel event
-- log, so it can never move a parcel's derived status — a bug in the app
-- must not be able to touch a parcel. It is a separate append-only support
-- log, tenant-scoped like every other operational table.
--
-- The report names its reporter (user_id) so the technical team has an
-- accountable author to ask a question of, but the reporter's PHONE is never
-- copied into the row: the phone is the notification address, not part of a
-- report.
--
-- Composite FK targets, like parcels (C9) and crew_assignments (000011): a
-- report can only name a user of the SAME tenant.
CREATE TABLE issue_reports (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sacco_id    bigint NOT NULL REFERENCES saccos(id),
    user_id     bigint NOT NULL,
    category    text NOT NULL CHECK (category IN ('bug','network','data','other')),
    subject     text NOT NULL,
    details     text NOT NULL,
    app_version text,
    device      text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT issue_reports_user_fk FOREIGN KEY (user_id, sacco_id) REFERENCES users(id, sacco_id)
);

-- The queue is read newest-first and is always scoped to one tenant.
CREATE INDEX issue_reports_recent_idx ON issue_reports (sacco_id, created_at DESC);

ALTER TABLE issue_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON issue_reports FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());
GRANT SELECT, INSERT ON issue_reports TO tracparc_app;

-- New identity sequence (issue_reports): the ALL SEQUENCES grant only covers
-- the sequences that existed when it ran, so the app role needs the grant
-- again for this table's sequence (see 000004 for the same note).
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;
