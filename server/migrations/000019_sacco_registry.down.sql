-- ============================================================
-- TracPrac — 000019_sacco_registry.down.sql
-- ============================================================
-- Reverts 000019_sacco_registry.up.sql.

REVOKE ALL ON FUNCTION platform_sacco_registry_audit(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_sacco_registry_users(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_sacco_registry_get(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_sacco_registry_list(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION sacco_registry_reactivate(bigint, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION sacco_registry_retire(bigint, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION sacco_registry_update(bigint, bigint, text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC;

DROP FUNCTION IF EXISTS platform_sacco_registry_audit(bigint);
DROP FUNCTION IF EXISTS platform_sacco_registry_users(bigint);
DROP FUNCTION IF EXISTS platform_sacco_registry_get(bigint);
DROP FUNCTION IF EXISTS platform_sacco_registry_list(text, text, text);
DROP FUNCTION IF EXISTS sacco_registry_reactivate(bigint, bigint, text);
DROP FUNCTION IF EXISTS sacco_registry_retire(bigint, bigint, text);
DROP FUNCTION IF EXISTS sacco_registry_update(bigint, bigint, text, text, text, text, text, text, text, text, text, text, text);

DROP INDEX IF EXISTS sacco_registry_audit_actor_idx;
DROP INDEX IF EXISTS sacco_registry_audit_sacco_idx;
ALTER TABLE sacco_registry_audit DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON sacco_registry_audit;
DROP TABLE IF EXISTS sacco_registry_audit;

DROP INDEX IF EXISTS saccos_registration_uq;
ALTER TABLE saccos
    DROP COLUMN IF EXISTS retired_at,
    DROP COLUMN IF EXISTS status,
    DROP COLUMN IF EXISTS email,
    DROP COLUMN IF EXISTS website,
    DROP COLUMN IF EXISTS physical_address,
    DROP COLUMN IF EXISTS county,
    DROP COLUMN IF EXISTS registration_number;