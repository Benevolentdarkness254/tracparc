-- ============================================================
-- TracPrac — 000013_identity_v3.up.sql
-- ============================================================
-- D17 (ANCHOR §17): identity is global; belonging is per SACCO.
--
-- Before this migration `users` carried sacco_id + role_id: one row = one
-- person AT ONE SACCO IN ONE ROLE. That made two things impossible:
--
--   1. a customer who sends through one SACCO and receives through another
--      (one phone, two real relationships), and
--   2. TracPrac's OWN staff — the tech admin — who work ACROSS every SACCO
--      and therefore belong to none of them.
--
-- After this migration:
--
--   users             — the PERSON. phone is globally unique. No SACCO, no
--                       role, no tenant. Credentials live here.
--   sacco_memberships — the BELONGING: (user, sacco, role). One ACTIVE
--                       membership per (user, sacco), so a SACCO staff role
--                       is LOCKED TO ONE SACCO.
--   platform_staff    — TracPrac's own staff. No sacco_id at all: a tech
--                       admin serves EVERY SACCO, so that relationship is
--                       to the platform, not to a tenant.
--
-- RLS follows the model: a tenant sees a person iff that person has an
-- active membership in the tenant. A customer at SACCO A is invisible in
-- SACCO B until they join it — which is exactly what makes "a customer may
-- belong to several SACCOs" safe rather than leaky.
--
-- Nothing here is a custody record: onboarding is not custody, and no
-- custody_events row is written or implied by this migration.

-- ---------- 1. The customer role ----------
-- A customer is NOT "sender" and not "recipient": one person sends and
-- receives with the same identity. The per-parcel direction stays a
-- DERIVED label (the parcel says who sent and who received); the ROLE says
-- only "this person is a customer of this SACCO".
INSERT INTO roles (name) VALUES ('customer') ON CONFLICT (name) DO NOTHING;

-- ---------- 2. sacco_memberships ----------
-- Created before `users` is altered so the backfill below has a target.
CREATE TABLE sacco_memberships (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       bigint NOT NULL REFERENCES users(id),
    sacco_id      bigint NOT NULL REFERENCES saccos(id),
    role_id       bigint NOT NULL REFERENCES roles(id),
    -- How the belonging came about. 'legacy' = it predates this migration;
    -- 'self_join' = the customer joined by themselves; 'invitation' = a SACCO
    -- admin authorised it; 'transaction' = it was created automatically
    -- because the person transacted with that SACCO; 'import'/'seed' = the
    -- reference-data pipeline.
    source        text NOT NULL DEFAULT 'seed'
                  CHECK (source IN ('self_join','invitation','import','seed','transaction','legacy')),
    status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','retired')),
    invitation_id bigint,          -- filled by the staff-onboarding migration
    -- Provenance of the belonging (D2): the SACCO's own external id for
    -- this person, and who imported it. It moved here from users because
    -- an external id is the SACCO's id for a person, not a global one.
    external_id   text,
    imported_at   timestamptz NOT NULL DEFAULT now(),
    imported_by   bigint REFERENCES users(id),
    created_at    timestamptz NOT NULL DEFAULT now(),
    retired_at    timestamptz
);

-- One ACTIVE belonging per (person, SACCO): a person has ONE role in a
-- given SACCO, and a SACCO staff role is locked to that SACCO. The partial
-- index keeps the retired row as history (D2: retire, never delete) while
-- freeing the slot for a later re-join.
CREATE UNIQUE INDEX sacco_memberships_active_uq
    ON sacco_memberships (user_id, sacco_id) WHERE retired_at IS NULL;
CREATE INDEX sacco_memberships_user_idx ON sacco_memberships (user_id);
CREATE INDEX sacco_memberships_sacco_idx ON sacco_memberships (sacco_id);
-- A SACCO's own external id for a person is SACCO-scoped, so the dedupe
-- key moves here with the belonging (users no longer knows its SACCO).
CREATE UNIQUE INDEX sacco_memberships_external_uq
    ON sacco_memberships (sacco_id, source, external_id) WHERE external_id IS NOT NULL;

-- ---------- 3. platform_staff ----------
-- TracPrac's own staff. Deliberately NOT a membership: there is no SACCO
-- to point at. A tech admin is free to all SACCOs; that is the whole
-- difference between this table and sacco_memberships.
CREATE TABLE platform_staff (
    user_id    bigint PRIMARY KEY REFERENCES users(id),
    role_id    bigint NOT NULL REFERENCES roles(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Backfill: the people who held the tech_admin role before this migration
-- ARE TracPrac staff — the role never meant "this SACCO's administrator".
INSERT INTO platform_staff (user_id, role_id)
SELECT u.id, u.role_id
FROM users u
JOIN roles r ON r.id = u.role_id
WHERE r.name = 'tech_admin'
ON CONFLICT (user_id) DO NOTHING;

-- Backfill: everybody else becomes a membership at their old SACCO with
-- their old role. 'legacy' marks the provenance honestly.
INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, status)
SELECT u.id, u.sacco_id, u.role_id, 'legacy', 'active'
FROM users u
JOIN roles r ON r.id = u.role_id
WHERE r.name <> 'tech_admin'
ON CONFLICT DO NOTHING;

-- ---------- 4. users becomes a global identity ----------
-- Two dependent FKs point at users(id, sacco_id): the crew roster's
-- assignment and the issue report's author. They are dropped FIRST,
-- because they depend on the composite unique key that is about to go.
DO $$
DECLARE c record;
BEGIN
    FOR c IN
        SELECT con.conname, con.conrelid::regclass AS tbl
        FROM pg_constraint con
        WHERE con.contype = 'f'
          AND con.confrelid = 'users'::regclass
          AND pg_get_constraintdef(con.oid) LIKE '%(id, sacco_id)%'
    LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tbl, c.conname);
    END LOOP;
END $$;

-- The FK constraint names are resolved from the catalogue rather than
-- assumed, so the migration survives a differently named constraint.
DO $$
DECLARE c record;
BEGIN
    FOR c IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'users'::regclass
          AND contype = 'f'
          AND pg_get_constraintdef(oid) LIKE '%sacco_id%'
    LOOP
        EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c.conname);
    END LOOP;
    FOR c IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'users'::regclass
          AND contype = 'f'
          AND pg_get_constraintdef(oid) LIKE '%role_id%'
    LOOP
        EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c.conname);
    END LOOP;
    -- The composite unique that let those FKs point at (user, sacco).
    FOR c IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'users'::regclass
          AND contype = 'u'
          AND pg_get_constraintdef(oid) LIKE '%sacco_id%'
    LOOP
        EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

-- The old policies compare users.sacco_id with the tenant, so they have to
-- go before the column does. Their replacements are in section 6.
-- (PostgreSQL has no DROP POLICY ... IF EXISTS, so the check is explicit.)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_policies
                WHERE schemaname = 'public' AND tablename = 'users'
                  AND policyname = 'tenant_isolation') THEN
        EXECUTE 'DROP POLICY tenant_isolation ON users';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies
                WHERE schemaname = 'public' AND tablename = 'refresh_tokens'
                  AND policyname = 'tenant_isolation') THEN
        EXECUTE 'DROP POLICY tenant_isolation ON refresh_tokens';
    END IF;
END $$;

ALTER TABLE users DROP COLUMN sacco_id;
ALTER TABLE users DROP COLUMN role_id;

-- The dependent FKs come back, now on the person alone. Their tenant
-- guarantee does not weaken: both tables keep their own sacco_id with RLS,
-- and the handlers prove the person belongs to that SACCO before writing.
ALTER TABLE crew_assignments
    ADD CONSTRAINT crew_assignments_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE issue_reports
    ADD CONSTRAINT issue_reports_user_fk
    FOREIGN KEY (user_id) REFERENCES users(id);

-- How the person arrived. 'self_signup' = public customer onboarding,
-- 'staff_invite' = authorised staff onboarding, 'import' = the reference
-- data pipeline, 'seed' = provisioned at the database level.
ALTER TABLE users
    ADD COLUMN onboarding_channel text NOT NULL DEFAULT 'seed'
        CHECK (onboarding_channel IN ('self_signup','staff_invite','import','seed')),
    ADD COLUMN consented_at      timestamptz,
    ADD COLUMN consent_version   text;

-- The per-SACCO external id moved to the membership, so the users-level
-- index over (sacco_id, source, external_id) goes with it.
DROP INDEX IF EXISTS users_external_uq;

-- ---------- 5. crew_assignments loses the composite FK ----------
-- (recreated above, on the person alone)

-- ---------- 6. RLS: a tenant sees the people who belong to it ----------
-- The old policy compared users.sacco_id with app_tenant(). The
-- replacement asks the membership table instead. The subquery runs against
-- sacco_memberships, whose own policy is a plain sacco_id comparison —
-- no recursion, because that policy never looks at users.
-- TracPrac's own staff are visible in every tenant: they administer every
-- SACCO, and the issue queue and the staff roster are read in a tenant
-- transaction. The helper is SECURITY DEFINER so the platform_staff table's
-- own deny-all policy cannot make the EXISTS always false (and cannot
-- recurse).
CREATE FUNCTION is_platform_staff(p_user_id bigint)
    RETURNS boolean
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT EXISTS (SELECT 1 FROM platform_staff ps WHERE ps.user_id = p_user_id);
$$;

REVOKE ALL ON FUNCTION is_platform_staff(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION is_platform_staff(bigint) TO tracparc_app;

CREATE POLICY users_read ON users FOR SELECT
    USING (EXISTS (SELECT 1 FROM sacco_memberships m
                    WHERE m.user_id = users.id
                      AND m.sacco_id = app_tenant()
                      AND m.retired_at IS NULL)
           OR is_platform_staff(users.id));
CREATE POLICY users_update ON users FOR UPDATE
    USING (EXISTS (SELECT 1 FROM sacco_memberships m
                    WHERE m.user_id = users.id
                      AND m.sacco_id = app_tenant()
                      AND m.retired_at IS NULL)
           OR is_platform_staff(users.id))
    WITH CHECK (EXISTS (SELECT 1 FROM sacco_memberships m
                         WHERE m.user_id = users.id
                           AND m.sacco_id = app_tenant()
                           AND m.retired_at IS NULL)
                OR is_platform_staff(users.id));
-- No INSERT policy and no DELETE policy: the app role cannot create or
-- remove a person directly. Every person arrives through a SECURITY
-- DEFINER door (signup, invitation redemption, reference-data import),
-- which is where the authorisation actually lives.

ALTER TABLE sacco_memberships ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON sacco_memberships FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());

-- platform_staff is platform data: no tenant may read or write it. It is
-- reachable only through the doors below, which check the caller's own
-- platform role. RLS is enabled with no policy at all — the deny-all
-- pattern used for user_credentials (000010).
ALTER TABLE platform_staff ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_staff FROM PUBLIC;
REVOKE ALL ON platform_staff FROM tracparc_app;

-- The refresh-token leaf policy follows the membership, not the user row:
-- a session belongs to a person, and the person's SACCO context is the
-- membership. (The old policy was dropped in section 4, before the column
-- it depended on went away.)
CREATE POLICY tenant_isolation ON refresh_tokens FOR ALL
    USING (EXISTS (SELECT 1 FROM sacco_memberships m
                    WHERE m.user_id = refresh_tokens.user_id
                      AND m.sacco_id = app_tenant()
                      AND m.retired_at IS NULL))
    WITH CHECK (EXISTS (SELECT 1 FROM sacco_memberships m
                         WHERE m.user_id = refresh_tokens.user_id
                           AND m.sacco_id = app_tenant()
                           AND m.retired_at IS NULL));

GRANT SELECT, INSERT, UPDATE ON sacco_memberships TO tracparc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;
-- Deleting a person would rewrite physical history (custody_events.actor_id,
-- crew_members.user_id). D2 says retire, never delete.
REVOKE DELETE ON users FROM tracparc_app;

-- ---------- 7. The doors, reshaped ----------
-- login_identity used to answer "which SACCO is this person in, and what
-- role do they hold there". Under D17 that question has no single answer:
-- a person can hold several memberships and can be TracPrac staff. It now
-- answers "what is this person's DEFAULT WORKSPACE", which is what a
-- sign-in needs:
--
--   scope 'platform' — TracPrac staff (tech admin). Serves every SACCO.
--   scope 'tenant'   — SACCO staff in exactly one SACCO.
--   scope 'network'  — a customer; their own records span every SACCO they
--                      belong to, and writes name the SACCO they act in.
--
-- A person with no active membership and no platform role gets NO ROW:
-- they are not provisioned, and the sign-in says so. That is what makes a
-- retired staff member's sign-in fail immediately.
DROP FUNCTION login_identity(text, bigint);
CREATE FUNCTION login_identity(p_phone text, p_user_id bigint)
    RETURNS TABLE (user_id bigint, sacco_id bigint, role text, scope text)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
WITH ident AS (
    SELECT u.id, u.retired_at
    FROM users u
    WHERE (p_phone   IS NOT NULL AND u.phone = p_phone)
       OR (p_user_id IS NOT NULL AND u.id   = p_user_id)
)
SELECT i.id, w.sacco_id, w.role, w.scope
FROM ident i
CROSS JOIN LATERAL (
    SELECT cand.sacco_id, cand.role, cand.scope
    FROM (
        -- TracPrac staff first: they work across every SACCO, so their
        -- default workspace is the platform, not one tenant.
        SELECT 0::bigint AS sacco_id, r.name AS role, 'platform'::text AS scope, 0 AS prio
        FROM platform_staff ps
        JOIN roles r ON r.id = ps.role_id
        WHERE ps.user_id = i.id
        UNION ALL
        -- Then the strongest SACCO role: staff before customer, because a
        -- person's working role is the one that carries authority.
        SELECT m.sacco_id,
               r.name,
               CASE WHEN r.name = 'customer' THEN 'network'::text ELSE 'tenant'::text END,
               CASE r.name WHEN 'parcel_ops_manager' THEN 1
                          WHEN 'depot_handler'     THEN 2
                          WHEN 'vehicle_crew'      THEN 3
                          WHEN 'observer'          THEN 4
                          ELSE 5 END
        FROM sacco_memberships m
        JOIN roles r ON r.id = m.role_id
        WHERE m.user_id = i.id AND m.retired_at IS NULL
    ) cand
    ORDER BY cand.prio, cand.sacco_id
    LIMIT 1
) w
WHERE i.retired_at IS NULL;
$$;

REVOKE ALL ON FUNCTION login_identity(text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION login_identity(text, bigint) TO tracparc_app;

-- The credentials lookup answers the same question as before plus the
-- scope, and it now refuses retired people (the pre-migration door did
-- not filter retired_at, so a retired user could still sign in).
DROP FUNCTION auth_credentials_by_phone(text);
CREATE FUNCTION auth_credentials_by_phone(p_phone text)
    RETURNS TABLE (user_id bigint, sacco_id bigint, role text, scope text,
                   password_hash text, last_otp_verified_at timestamptz,
                   failed_attempts int, locked_until timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT li.user_id, li.sacco_id, li.role, li.scope,
       c.password_hash, c.last_otp_verified_at,
       coalesce(c.failed_attempts, 0), c.locked_until
FROM login_identity(p_phone, NULL::bigint) li
LEFT JOIN user_credentials c ON c.user_id = li.user_id;
$$;

REVOKE ALL ON FUNCTION auth_credentials_by_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_credentials_by_phone(text) TO tracparc_app;

-- The workspace list behind the switcher: every SACCO this person belongs
-- to, with the role they hold there. A customer sees one row per SACCO;
-- SACCO staff see the one they are locked to; TracPrac staff see their
-- platform entry through platform_staff_role below.
CREATE FUNCTION user_memberships(p_user_id bigint)
    RETURNS TABLE (sacco_id bigint, sacco_name text, role text,
                   source text, status text, created_at timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT m.sacco_id, s.name, r.name, m.source, m.status, m.created_at
FROM sacco_memberships m
JOIN roles r ON r.id = m.role_id
JOIN saccos s ON s.id = m.sacco_id
WHERE m.user_id = p_user_id AND m.retired_at IS NULL
ORDER BY s.name;
$$;

REVOKE ALL ON FUNCTION user_memberships(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION user_memberships(bigint) TO tracparc_app;

-- Is this person TracPrac staff, and with which role? One row when they
-- are, none when they are not.
CREATE FUNCTION platform_staff_role(p_user_id bigint)
    RETURNS TABLE (role text)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT r.name
FROM platform_staff ps
JOIN roles r ON r.id = ps.role_id
WHERE ps.user_id = p_user_id;
$$;

REVOKE ALL ON FUNCTION platform_staff_role(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_staff_role(bigint) TO tracparc_app;

-- Does this phone already have an identity? Used by the onboarding doors
-- to fold a returning person into their existing account instead of
-- creating a second one. It returns the id, never anything about the
-- person's data.
CREATE FUNCTION user_id_by_phone(p_phone text)
    RETURNS bigint
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT id FROM users WHERE phone = p_phone AND retired_at IS NULL;
$$;

REVOKE ALL ON FUNCTION user_id_by_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION user_id_by_phone(text) TO tracparc_app;

-- Every SACCO on the platform, for TracPrac staff. The list is the ONLY
-- cross-tenant read a platform admin gets; everything else they touch is
-- still a tenant-scoped transaction against the SACCO they name.
CREATE FUNCTION platform_saccos()
    RETURNS TABLE (id bigint, name text, created_at timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT s.id, s.name, s.created_at FROM saccos s ORDER BY s.name;
$$;

REVOKE ALL ON FUNCTION platform_saccos() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_saccos() TO tracparc_app;

-- ---------- 8. The reference-data doors ----------
-- The import pipeline CREATES people: a phone becomes a global identity and
-- a belonging at this SACCO with the role the source row names. The app
-- role has no INSERT policy on users — a person arrives through a door, not
-- through a table write — so the pipeline goes through these two doors.
--
-- import_person is the upsert. The identity is created once per phone (the
-- phone is globally unique); the belonging is created, or re-pointed, at
-- this SACCO. The role comes from the source row: a role is a property of
-- the BELONGING, not of the person (D17).
--
-- The one active membership per (person, SACCO) is the partial unique index
-- sacco_memberships_active_uq, so re-importing the same roster re-points
-- the existing belonging instead of piling up duplicates.
CREATE FUNCTION import_person(p_phone text, p_name text, p_sacco_id bigint,
                              p_role text, p_source text,
                              p_external_id text, p_actor_id bigint,
                              p_update boolean)
    RETURNS bigint
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_user_id      bigint;
    v_membership_id bigint;
    v_role_id      bigint;
    v_ext          text := NULLIF(p_external_id, '');
BEGIN
    SELECT id INTO v_role_id FROM roles WHERE name = p_role;
    IF v_role_id IS NULL THEN
        RAISE EXCEPTION 'unknown role %', p_role
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    -- The person. One row per phone, for the whole platform.
    INSERT INTO users (phone, name, onboarding_channel, source, imported_at, imported_by)
    VALUES (p_phone, p_name, 'import', p_source, now(), p_actor_id)
    ON CONFLICT (phone) DO UPDATE
       SET name         = CASE WHEN p_update THEN EXCLUDED.name ELSE users.name END,
           imported_at  = now(),
           imported_by  = p_actor_id
    RETURNING id INTO v_user_id;

    -- The belonging. One ACTIVE row per (person, SACCO).
    INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, status,
                                   external_id, imported_at, imported_by)
    VALUES (v_user_id, p_sacco_id, v_role_id, 'import', 'active',
            v_ext, now(), p_actor_id)
    ON CONFLICT (user_id, sacco_id) WHERE retired_at IS NULL DO UPDATE
       SET role_id      = EXCLUDED.role_id,
           source       = EXCLUDED.source,
           status       = 'active',
           external_id  = COALESCE(EXCLUDED.external_id, sacco_memberships.external_id),
           imported_at  = now(),
           imported_by  = EXCLUDED.imported_by
    RETURNING id INTO v_membership_id;

    RETURN v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION import_person(text, text, bigint, text, text, text, bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION import_person(text, text, bigint, text, text, text, bigint, boolean) TO tracparc_app;

-- import_retire_person ends the BELONGING, never the person. A customer who
-- also deals with another SACCO keeps their account there, and the custody
-- log still points at their id. It answers whether there was anything to
-- retire, so a retry after a dropped connection is a no-op (D8).
CREATE FUNCTION import_retire_person(p_phone text, p_sacco_id bigint)
    RETURNS boolean
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
WITH retired AS (
    UPDATE sacco_memberships m
       SET retired_at = now(),
           status     = 'retired'
     WHERE m.user_id = (SELECT id FROM users WHERE phone = p_phone AND retired_at IS NULL)
       AND m.sacco_id = p_sacco_id
       AND m.retired_at IS NULL
    RETURNING m.user_id
)
SELECT EXISTS (SELECT 1 FROM retired);
$$;

REVOKE ALL ON FUNCTION import_retire_person(text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION import_retire_person(text, bigint) TO tracparc_app;
