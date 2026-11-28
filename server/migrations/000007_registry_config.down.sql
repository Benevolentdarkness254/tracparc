-- Reverse 000007 in dependency order: drop indexes before the added columns,
-- and drop the new tables before anything that could reference them.
DROP TABLE IF EXISTS domain_config;
DROP INDEX IF EXISTS import_reports_sacco_idx;
DROP TABLE IF EXISTS import_reports;
DROP INDEX IF EXISTS users_external_uq;
ALTER TABLE users
    DROP COLUMN IF EXISTS retired_at,
    DROP COLUMN IF EXISTS imported_by,
    DROP COLUMN IF EXISTS imported_at,
    DROP COLUMN IF EXISTS external_id,
    DROP COLUMN IF EXISTS source;
