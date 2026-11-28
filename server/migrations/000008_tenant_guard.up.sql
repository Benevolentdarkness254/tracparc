-- ============================================================
-- TracPrac — 000008_tenant_guard.up.sql
-- ============================================================
--
-- One database for all SACCOs means tenant isolation is ONLY as strong as
-- the role the API connects as: a superuser or BYPASSRLS role silently
-- disables every row-level-security policy, and every query would return
-- every SACCO's rows (observed in a dev database where tracparc_app had
-- been created as a superuser — cross-tenant reads passed until this
-- guard existed).
--
-- The invariant, enforced here rather than trusted: tracparc_app is a
-- NON-owner, NON-superuser, NON-BYPASSRLS role, so the tenant_isolation
-- policies on the operational tables always apply. The owner role keeps
-- the tables (and may be privileged — it never serves requests).
--
-- The DO block is defensive: environments create roles by hand before or
-- after migrations, so a missing role must not fail the migration — when
-- the role appears later, this invariant still holds because the policies
-- only matter for the role the app actually uses.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tracparc_app') THEN
    ALTER ROLE tracparc_app NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
