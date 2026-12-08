-- ============================================================
-- TracPrac — 000019_sacco_registry.up.sql
-- ============================================================
--
-- The SACCO registry: tenant lifecycle metadata on top of the onboarding
-- record (000016). Onboarding creates a SACCO; the registry governs its
-- life on the platform — status (active / suspended / retired), the
-- Kenyan registration number, county of operation, and an append-only
-- audit trail of every registry change (D2: retire, never delete).
--
-- Registry writes are platform acts (tech_admin only) through SECURITY
-- DEFINER doors, because the caller must see and touch every tenant.
-- Reads are cross-tenant for the same reason.
--
-- Nothing here is a custody record: registry rows are not custody events,
-- and retiring a SACCO retires its memberships, not its people or its
-- history (custody_events.actor_id keeps resolving).

-- ---------- 1. Registry columns on saccos ----------
ALTER TABLE saccos
    ADD COLUMN registration_number text,                              -- Kenya SACCO registrar number
    ADD COLUMN county              text,                              -- county of principal operation
    ADD COLUMN physical_address    text,                              -- registered office / depot address
    ADD COLUMN website             text,
    ADD COLUMN email               text,
    ADD COLUMN status              text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'retired')),
    ADD COLUMN retired_at          timestamptz;

-- One ACTIVE registration per registration number: retired SACCOs free
-- their number for reuse, but a live SACCO's number stays unique.
CREATE UNIQUE INDEX saccos_registration_uq
    ON saccos (registration_number) WHERE registration_number IS NOT NULL AND retired_at IS NULL;

-- ---------- 2. Append-only registry audit ----------
CREATE TABLE sacco_registry_audit (
    id             bigserial PRIMARY KEY,
    sacco_id       bigint NOT NULL REFERENCES saccos(id),
    actor_id       bigint NOT NULL REFERENCES users(id),
    action         text NOT NULL
        CHECK (action IN ('created', 'updated', 'retired', 'reactivated')),
    before_snapshot jsonb DEFAULT '{}'::jsonb,
    after_snapshot  jsonb DEFAULT '{}'::jsonb,
    note           text,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sacco_registry_audit_sacco_idx ON sacco_registry_audit (sacco_id, created_at DESC);
CREATE INDEX sacco_registry_audit_actor_idx ON sacco_registry_audit (actor_id, created_at DESC);

ALTER TABLE sacco_registry_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON sacco_registry_audit FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());

REVOKE ALL ON sacco_registry_audit FROM PUBLIC;
REVOKE ALL ON sacco_registry_audit FROM tracparc_app;
GRANT SELECT, INSERT ON sacco_registry_audit TO tracparc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;

-- ---------- 3. Registry write doors (platform staff only) ----------
-- sacco_registry_update changes any registry field in one transaction,
-- records the before/after snapshots for the audit trail, and returns the
-- current row. Retiring is a separate action so a retirement is never an
-- accidental side effect of an edit.
CREATE FUNCTION sacco_registry_update(
    p_sacco_id        bigint,
    p_actor_id        bigint,
    p_name            text,
    p_slug            text,
    p_tagline         text,
    p_contact_phone   text,
    p_registration_number text,
    p_county          text,
    p_physical_address text,
    p_website         text,
    p_email           text,
    p_status          text,
    p_note            text)
    RETURNS TABLE (
        sacco_id              bigint,
        name                  text,
        slug                  text,
        status                text,
        registration_number   text,
        county                text)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_status   text;
    v_before   jsonb;
    v_after    jsonb;
BEGIN
    -- Authority: only TracPrac staff touch the registry.
    IF NOT is_platform_staff(p_actor_id) THEN
        RAISE EXCEPTION 'only TracPrac staff may update the SACCO registry'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- The SACCO must exist and must not already be retired.
    SELECT s.status INTO v_status FROM saccos s WHERE s.id = p_sacco_id;
    IF v_status IS NULL THEN
        RAISE EXCEPTION 'SACCO not found' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_status = 'retired' THEN
        RAISE EXCEPTION 'cannot update a retired SACCO'
            USING ERRCODE = 'check_violation';
    END IF;

    -- Before snapshot (only the registry-relevant columns).
    SELECT jsonb_build_object(
               'name', s.name, 'slug', s.slug, 'tagline', s.tagline,
               'contact_phone', s.contact_phone,
               'registration_number', s.registration_number,
               'county', s.county, 'physical_address', s.physical_address,
               'website', s.website, 'email', s.email, 'status', s.status)
    INTO v_before
    FROM saccos s WHERE s.id = p_sacco_id;

    -- The update. status changes pass straight through; retirement uses its
    -- own door so intent is explicit and auditable separately.
    UPDATE saccos
       SET name             = NULLIF(trim(p_name), ''),
           slug             = NULLIF(trim(p_slug), ''),
           tagline          = COALESCE(p_tagline, ''),
           contact_phone    = NULLIF(p_contact_phone, ''),
           registration_number = NULLIF(p_registration_number, ''),
           county           = NULLIF(p_county, ''),
           physical_address = NULLIF(p_physical_address, ''),
           website          = NULLIF(p_website, ''),
           email            = NULLIF(p_email, ''),
           status           = CASE WHEN p_status IS NOT NULL THEN p_status ELSE status END
     WHERE id = p_sacco_id;

    -- After snapshot.
    SELECT jsonb_build_object(
               'name', s.name, 'slug', s.slug, 'tagline', s.tagline,
               'contact_phone', s.contact_phone,
               'registration_number', s.registration_number,
               'county', s.county, 'physical_address', s.physical_address,
               'website', s.website, 'email', s.email, 'status', s.status)
    INTO v_after
    FROM saccos s WHERE s.id = p_sacco_id;

    -- Audit row: who changed what, and when.
    INSERT INTO sacco_registry_audit
        (sacco_id, actor_id, action, before_snapshot, after_snapshot, note)
    VALUES (p_sacco_id, p_actor_id, 'updated', v_before, v_after, NULLIF(p_note, ''));

    RETURN QUERY
    SELECT s.id, s.name, s.slug, s.status, s.registration_number, s.county
    FROM saccos s WHERE s.id = p_sacco_id;
END;
$$;

REVOKE ALL ON FUNCTION sacco_registry_update(bigint, bigint, text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sacco_registry_update(bigint, bigint, text, text, text, text, text, text, text, text, text, text, text) TO tracparc_app;

-- sacco_registry_retire ends a SACCO's active life. It retires every active
-- membership in the SACCO (belongings end, people and history stay) and sets
-- status = 'retired' with retired_at. A retired SACCO can be reactivated.
CREATE FUNCTION sacco_registry_retire(
    p_sacco_id bigint,
    p_actor_id bigint,
    p_note     text)
    RETURNS TABLE (sacco_id bigint, name text, status text, retired_at timestamptz)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_status text;
    v_before jsonb;
    v_after  jsonb;
BEGIN
    IF NOT is_platform_staff(p_actor_id) THEN
        RAISE EXCEPTION 'only TracPrac staff may retire a SACCO'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT s.status INTO v_status FROM saccos s WHERE s.id = p_sacco_id;
    IF v_status IS NULL THEN
        RAISE EXCEPTION 'SACCO not found' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_status = 'retired' THEN
        RAISE EXCEPTION 'SACCO is already retired' USING ERRCODE = 'check_violation';
    END IF;

    SELECT jsonb_build_object('status', s.status, 'retired_at', s.retired_at)
    INTO v_before FROM saccos s WHERE s.id = p_sacco_id;

    -- End every active belonging in this SACCO (D2: the people stay, the
    -- belonging ends, and custody_events.actor_id keeps resolving).
    UPDATE sacco_memberships m
       SET retired_at = now(), status = 'retired'
     WHERE m.sacco_id = p_sacco_id
       AND m.retired_at IS NULL;

    UPDATE saccos
       SET status = 'retired', retired_at = now()
     WHERE id = p_sacco_id;

    SELECT jsonb_build_object('status', s.status, 'retired_at', s.retired_at)
    INTO v_after FROM saccos s WHERE s.id = p_sacco_id;

    INSERT INTO sacco_registry_audit
        (sacco_id, actor_id, action, before_snapshot, after_snapshot, note)
    VALUES (p_sacco_id, p_actor_id, 'retired', v_before, v_after, NULLIF(p_note, ''));

    RETURN QUERY
    SELECT s.id, s.name, s.status, s.retired_at
    FROM saccos s WHERE s.id = p_sacco_id;
END;
$$;

REVOKE ALL ON FUNCTION sacco_registry_retire(bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sacco_registry_retire(bigint, bigint, text) TO tracparc_app;

-- sacco_registry_reactivate brings a retired SACCO back to active life.
-- Memberships are NOT automatically reinstated: an administrator re-joins or
-- re-invites people deliberately.
CREATE FUNCTION sacco_registry_reactivate(
    p_sacco_id bigint,
    p_actor_id bigint,
    p_note     text)
    RETURNS TABLE (sacco_id bigint, name text, status text, retired_at timestamptz)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_status text;
    v_before jsonb;
    v_after  jsonb;
BEGIN
    IF NOT is_platform_staff(p_actor_id) THEN
        RAISE EXCEPTION 'only TracPrac staff may reactivate a SACCO'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT s.status INTO v_status FROM saccos s WHERE s.id = p_sacco_id;
    IF v_status IS NULL THEN
        RAISE EXCEPTION 'SACCO not found' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_status <> 'retired' THEN
        RAISE EXCEPTION 'only a retired SACCO can be reactivated'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT jsonb_build_object('status', s.status, 'retired_at', s.retired_at)
    INTO v_before FROM saccos s WHERE s.id = p_sacco_id;

    UPDATE saccos
       SET status = 'active', retired_at = NULL
     WHERE id = p_sacco_id;

    SELECT jsonb_build_object('status', s.status, 'retired_at', s.retired_at)
    INTO v_after FROM saccos s WHERE s.id = p_sacco_id;

    INSERT INTO sacco_registry_audit
        (sacco_id, actor_id, action, before_snapshot, after_snapshot, note)
    VALUES (p_sacco_id, p_actor_id, 'reactivated', v_before, v_after, NULLIF(p_note, ''));

    RETURN QUERY
    SELECT s.id, s.name, s.status, s.retired_at
    FROM saccos s WHERE s.id = p_sacco_id;
END;
$$;

REVOKE ALL ON FUNCTION sacco_registry_reactivate(bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sacco_registry_reactivate(bigint, bigint, text) TO tracparc_app;

-- ---------- 4. Registry read doors (cross-tenant, platform staff) ----------
-- platform_sacco_registry_list: every SACCO with registry metadata and a
-- count of active staff memberships. The order is stable (name).
CREATE FUNCTION platform_sacco_registry_list(
    p_status text DEFAULT NULL,
    p_county text DEFAULT NULL,
    p_q      text DEFAULT NULL)
    RETURNS TABLE (
        id              bigint,
        name            text,
        slug            text,
        tagline         text,
        contact_phone   text,
        registration_number text,
        county          text,
        physical_address text,
        website         text,
        email           text,
        status          text,
        retired_at      timestamptz,
        created_at      timestamptz,
        active_staff    bigint)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT s.id,
       s.name,
       s.slug,
       s.tagline,
       s.contact_phone,
       s.registration_number,
       s.county,
       s.physical_address,
       s.website,
       s.email,
       s.status,
       s.retired_at,
       s.created_at,
       COALESCE((
           SELECT count(*)
           FROM sacco_memberships m
           JOIN roles r ON r.id = m.role_id
           WHERE m.sacco_id = s.id
             AND m.retired_at IS NULL
             AND r.name <> 'customer'), 0) AS active_staff
FROM saccos s
WHERE (p_status IS NULL OR s.status = p_status)
  AND (p_county IS NULL OR s.county = p_county)
  AND (p_q IS NULL OR s.name ILIKE '%' || p_q || '%'
       OR s.slug ILIKE '%' || p_q || '%'
       OR s.registration_number ILIKE '%' || p_q || '%')
ORDER BY s.name;
$$;

REVOKE ALL ON FUNCTION platform_sacco_registry_list(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_sacco_registry_list(text, text, text) TO tracparc_app;

-- platform_sacco_registry_get: one SACCO's full registry record.
CREATE FUNCTION platform_sacco_registry_get(p_sacco_id bigint)
    RETURNS TABLE (
        id              bigint,
        name            text,
        slug            text,
        tagline         text,
        contact_phone   text,
        registration_number text,
        county          text,
        physical_address text,
        website         text,
        email           text,
        status          text,
        retired_at      timestamptz,
        created_at      timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT s.id, s.name, s.slug, s.tagline, s.contact_phone,
       s.registration_number, s.county, s.physical_address,
       s.website, s.email, s.status, s.retired_at, s.created_at
FROM saccos s WHERE s.id = p_sacco_id;
$$;

REVOKE ALL ON FUNCTION platform_sacco_registry_get(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_sacco_registry_get(bigint) TO tracparc_app;

-- platform_sacco_registry_users: the people who belong to a SACCO, active
-- and retired, with their role and membership status. Retired rows show so
-- an administrator can reinstate (D24).
CREATE FUNCTION platform_sacco_registry_users(p_sacco_id bigint)
    RETURNS TABLE (
        user_id    bigint,
        phone      text,
        name       text,
        role       text,
        source     text,
        status     text,
        external_id text,
        created_at timestamptz,
        retired_at timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT m.user_id, u.phone, u.name, r.name, m.source, m.status,
       m.external_id, m.created_at, m.retired_at
FROM sacco_memberships m
JOIN users u ON u.id = m.user_id
JOIN roles r ON r.id = m.role_id
WHERE m.sacco_id = p_sacco_id
ORDER BY u.name;
$$;

REVOKE ALL ON FUNCTION platform_sacco_registry_users(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_sacco_registry_users(bigint) TO tracparc_app;

-- platform_sacco_registry_audit: the audit trail for one SACCO.
CREATE FUNCTION platform_sacco_registry_audit(p_sacco_id bigint)
    RETURNS TABLE (
        id             bigint,
        actor_id       bigint,
        actor_name     text,
        action         text,
        before_snapshot jsonb,
        after_snapshot  jsonb,
        note           text,
        created_at     timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT a.id, a.actor_id, u.name, a.action, a.before_snapshot,
       a.after_snapshot, a.note, a.created_at
FROM sacco_registry_audit a
JOIN users u ON u.id = a.actor_id
WHERE a.sacco_id = p_sacco_id
ORDER BY a.created_at DESC;
$$;

REVOKE ALL ON FUNCTION platform_sacco_registry_audit(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_sacco_registry_audit(bigint) TO tracparc_app;