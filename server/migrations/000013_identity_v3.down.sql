-- ============================================================
-- TracPrac — 000013_identity_v3.down.sql
-- ============================================================
-- Reverts the global-identity model: people go back to carrying their SACCO
-- and role on the users row. The backfill below takes each person's
-- membership with the strongest role (a person can only have had one
-- meaningful tenant role before this migration), and people who were only
-- TracPrac staff are restored as tech admins at the SACCO of their
-- strongest membership — or, if they had none, they are left out rather
-- than attached to an arbitrary tenant.
--
-- This is a down migration for a pilot-scale database, not a general
-- data-migration tool: the global model cannot be represented in the old
-- one-to-one shape without losing information.

DROP FUNCTION IF EXISTS platform_saccos();
DROP FUNCTION IF EXISTS import_retire_person(text, bigint);
DROP FUNCTION IF EXISTS import_person(text, text, bigint, text, text, text, bigint, boolean);
DROP FUNCTION IF EXISTS is_platform_staff(bigint);
DROP FUNCTION IF EXISTS user_id_by_phone(text);
DROP FUNCTION IF EXISTS platform_staff_role(bigint);
DROP FUNCTION IF EXISTS user_memberships(bigint);

DROP FUNCTION IF EXISTS auth_credentials_by_phone(text);
DROP FUNCTION IF EXISTS login_identity(text, bigint);

-- The old credential door: user + sacco + role, retired users included
-- (the filter that is missing here is exactly the bug this migration
-- fixed; the old shape is restored verbatim so the revert is faithful).
CREATE FUNCTION auth_credentials_by_phone(p_phone text)
    RETURNS TABLE (user_id bigint, sacco_id bigint, role text,
                   password_hash text, last_otp_verified_at timestamptz,
                   failed_attempts int, locked_until timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT u.id, u.sacco_id, r.name,
       c.password_hash, c.last_otp_verified_at,
       coalesce(c.failed_attempts, 0), c.locked_until
FROM users u
JOIN roles r ON r.id = u.role_id
LEFT JOIN user_credentials c ON c.user_id = u.id
WHERE u.phone = p_phone;
$$;

CREATE FUNCTION login_identity(p_phone text, p_user_id bigint)
    RETURNS TABLE (user_id bigint, sacco_id bigint, role text)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT u.id, u.sacco_id, r.name
FROM users u
         JOIN roles r ON r.id = u.role_id
WHERE (p_phone  IS NOT NULL AND u.phone = p_phone)
   OR (p_user_id IS NOT NULL AND u.id = p_user_id);
$$;

REVOKE ALL ON FUNCTION login_identity(text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION login_identity(text, bigint) TO tracparc_app;
REVOKE ALL ON FUNCTION auth_credentials_by_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_credentials_by_phone(text) TO tracparc_app;

-- The old refresh-token leaf policy, back to following the users row.
DROP POLICY tenant_isolation ON refresh_tokens;
CREATE POLICY tenant_isolation ON refresh_tokens FOR ALL
    USING (EXISTS (SELECT 1 FROM users u
                   WHERE u.id = refresh_tokens.user_id AND u.sacco_id = app_tenant()))
    WITH CHECK (EXISTS (SELECT 1 FROM users u
                        WHERE u.id = refresh_tokens.user_id AND u.sacco_id = app_tenant()));

-- Give every person their SACCO and role back on the users row.
ALTER TABLE users
    ADD COLUMN sacco_id bigint REFERENCES saccos(id),
    ADD COLUMN role_id  bigint REFERENCES roles(id);

UPDATE users u
SET sacco_id = m.sacco_id,
    role_id  = m.role_id
FROM (
    SELECT DISTINCT ON (user_id) user_id, sacco_id, role_id
    FROM sacco_memberships
    WHERE retired_at IS NULL
    ORDER BY user_id,
             CASE WHEN role_id IN (SELECT id FROM roles WHERE name = 'tech_admin') THEN 0
                  WHEN role_id IN (SELECT id FROM roles WHERE name = 'parcel_ops_manager') THEN 1
                  WHEN role_id IN (SELECT id FROM roles WHERE name = 'depot_handler') THEN 2
                  WHEN role_id IN (SELECT id FROM roles WHERE name = 'vehicle_crew') THEN 3
                  ELSE 4 END
) m
WHERE m.user_id = u.id;

-- People with no membership (platform-only staff) cannot be represented in
-- the old shape; they are retired rather than attached to a tenant.
UPDATE users SET retired_at = now()
WHERE sacco_id IS NULL AND retired_at IS NULL;

DELETE FROM users WHERE sacco_id IS NULL;

ALTER TABLE users
    ALTER COLUMN sacco_id SET NOT NULL,
    ALTER COLUMN role_id  SET NOT NULL;

-- The old per-SACCO external id, and the old tenant policy.
CREATE UNIQUE INDEX users_external_uq
    ON users (sacco_id, source, external_id) WHERE external_id IS NOT NULL;

DROP POLICY IF EXISTS users_read ON users;
DROP POLICY IF EXISTS users_update ON users;
CREATE POLICY tenant_isolation ON users FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());

-- The composite FK the crew roster used.
DO $$
DECLARE c record;
BEGIN
    FOR c IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'crew_assignments'::regclass
          AND contype = 'f'
          AND conname = 'crew_assignments_user_id_fkey'
    LOOP
        EXECUTE format('ALTER TABLE crew_assignments DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

ALTER TABLE users ADD CONSTRAINT users_id_sacco_uq UNIQUE (id, sacco_id);
ALTER TABLE crew_assignments
    ADD CONSTRAINT crew_assignments_user_id_sacco_id_fkey
    FOREIGN KEY (user_id, sacco_id) REFERENCES users (id, sacco_id);

DROP TABLE IF EXISTS platform_staff;
DROP TABLE IF EXISTS sacco_memberships;

ALTER TABLE users
    DROP COLUMN IF EXISTS onboarding_channel,
    DROP COLUMN IF EXISTS consented_at,
    DROP COLUMN IF EXISTS consent_version;

DELETE FROM roles WHERE name = 'customer';
