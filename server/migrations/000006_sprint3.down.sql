-- Reverse Sprint 3. Restore the 000001 grant surface, then drop the added
-- columns / indexes / table. Order matters: drop dependent objects first.
DROP TABLE IF EXISTS loyalty_tiers;

DROP INDEX IF EXISTS loyalty_entries_account_idx;
DROP INDEX IF EXISTS complaints_parcel_idx;
DROP INDEX IF EXISTS complaints_queue_idx;

-- 000001 granted SELECT, INSERT, UPDATE, DELETE on all tables; restore the
-- DELETE / UPDATE rights this migration carved out.
GRANT UPDATE, DELETE ON loyalty_entries TO tracparc_app;
GRANT DELETE ON complaints TO tracparc_app;

ALTER TABLE complaints
    DROP COLUMN IF EXISTS issue_type,
    DROP COLUMN IF EXISTS description,
    DROP COLUMN IF EXISTS response,
    DROP COLUMN IF EXISTS updated_at,
    DROP COLUMN IF EXISTS closed_at;
