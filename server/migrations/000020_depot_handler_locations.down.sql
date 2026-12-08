-- ============================================================
-- TracPrac — 000020_depot_handler_locations.down.sql
-- ============================================================
-- Reverts 000020_depot_handler_locations.up.sql.

REVOKE ALL ON FUNCTION platform_depot_handler_assignments_list(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION depot_handler_reinstate(bigint, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION depot_handler_retire(bigint, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION depot_handler_assign(bigint, bigint, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION depot_location_set(bigint, bigint, double precision, double precision, text) FROM PUBLIC;

DROP FUNCTION IF EXISTS platform_depot_handler_assignments_list(bigint);
DROP FUNCTION IF EXISTS depot_handler_reinstate(bigint, bigint, text);
DROP FUNCTION IF EXISTS depot_handler_retire(bigint, bigint, text);
DROP FUNCTION IF EXISTS depot_handler_assign(bigint, bigint, bigint, text);
DROP FUNCTION IF EXISTS depot_location_set(bigint, bigint, double precision, double precision, text);

DROP INDEX IF EXISTS depot_handler_assignments_depot_idx;
DROP INDEX IF EXISTS depot_handler_assignments_one_active;
ALTER TABLE depot_handler_assignments DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON depot_handler_assignments;
DROP TABLE IF EXISTS depot_handler_assignments;

DROP INDEX IF EXISTS depots_location_idx;
ALTER TABLE depots
    DROP COLUMN IF EXISTS longitude,
    DROP COLUMN IF EXISTS latitude;
