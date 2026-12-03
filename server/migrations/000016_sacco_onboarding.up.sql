-- ============================================================
-- TracPrac — 000016_sacco_onboarding.up.sql
-- ============================================================

-- D21: onboarding a SACCO is a PLATFORM act. Before this, a SACCO only ever
-- existed if somebody inserted the row by hand — the product could not
-- introduce itself to a new cooperative without a database admin.
--
-- Two doors, both SECURITY DEFINER, both cross-tenant by nature:
--
--   * platform_onboard_sacco — creates the tenant AND the first ops manager's
--     invitation in one transaction, so a SACCO is never created without
--     somebody who can actually run it;
--   * platform_sacco_directory — the platform's read of the tenant list.
--
-- The create door re-checks is_platform_staff(p_inviter_user_id) even though
-- the handler already gated on the session scope: a door that anyone with
-- EXECUTE could call for an arbitrary inviter would be a back door into
-- tenant creation. The check inside is the authority, not the handler.
--
-- The slug is derived from the name and made unique here rather than by the
-- client: the slug is printed on QR codes, so "Umoja Shuttle" and
-- "Umoja Shuttle " must not collide into the same printed path — and two
-- SACCOs called the same thing must not either.

CREATE FUNCTION platform_onboard_sacco(
    p_name                 text,
    p_slug                 text,
    p_tagline              text,
    p_contact_phone        text,
    p_public_signup        boolean,
    p_inviter_user_id      bigint,
    p_admin_phone          text,
    p_admin_name           text,
    p_invite_token_hash    text,
    p_invite_expires_at    timestamptz)
    RETURNS TABLE (sacco_id bigint,
                   sacco_name text,
                   sacco_slug text,
                   invitation_id bigint,
                   invitation_expires_at timestamptz)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_id         bigint;
    v_slug       text;
    v_candidate  text;
    v_suffix     int  := 2;
    v_role_id    bigint;
    v_inv_id     bigint;
BEGIN
    IF NOT is_platform_staff(p_inviter_user_id) THEN
        RAISE EXCEPTION 'only TracPrac staff may onboard a SACCO'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT r.id INTO v_role_id FROM roles r WHERE r.name = 'parcel_ops_manager';
    IF v_role_id IS NULL THEN
        RAISE EXCEPTION 'parcel_ops_manager role is missing'
            USING ERRCODE = 'no_data_found';
    END IF;

    -- A temporary slug first: the real one depends on the new id, and the
    -- unique index would otherwise reject a placeholder we are about to
    -- replace.
    INSERT INTO saccos (name, slug, tagline, contact_phone, public_signup)
    VALUES (p_name,
            'pending-' || gen_random_uuid()::text,
            COALESCE(p_tagline, ''),
            NULLIF(p_contact_phone, ''),
            COALESCE(p_public_signup, true))
    RETURNING id INTO v_id;

    v_slug := lower(trim(both '-' FROM
        regexp_replace(COALESCE(NULLIF(trim(p_slug), ''), p_name),
                       '[^a-zA-Z0-9]+', '-', 'g')));
    IF v_slug = '' THEN
        v_slug := 'sacco-' || v_id;
    END IF;
    v_candidate := v_slug;
    WHILE EXISTS (SELECT 1 FROM saccos s WHERE s.slug = v_candidate AND s.id <> v_id) LOOP
        v_candidate := v_slug || '-' || v_suffix;
        v_suffix := v_suffix + 1;
    END LOOP;
    UPDATE saccos SET slug = v_candidate WHERE id = v_id;

    -- The first ops manager, invited in the same breath. Only the hash of the
    -- token is stored (D19 rule); the plaintext is returned once, to the
    -- admin who is onboarding.
    INSERT INTO staff_invitations (sacco_id, phone, name, role_id,
                                   token_hash, invited_by, expires_at)
    VALUES (v_id, p_admin_phone, p_admin_name, v_role_id,
            p_invite_token_hash, p_inviter_user_id, p_invite_expires_at)
    RETURNING id INTO v_inv_id;

    RETURN QUERY SELECT v_id, p_name, v_candidate, v_inv_id, p_invite_expires_at;
END;
$$;

REVOKE ALL ON FUNCTION platform_onboard_sacco(text, text, text, text, boolean,
                                               bigint, text, text, text, timestamptz)
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_onboard_sacco(text, text, text, text, boolean,
                                                  bigint, text, text, text, timestamptz)
    TO tracparc_app;

-- The platform's view of its tenants: everything an admin needs to tell one
-- SACCO from another, plus whether anybody actually staffs it yet.
CREATE FUNCTION platform_sacco_directory()
    RETURNS TABLE (id bigint,
                   name text,
                   slug text,
                   tagline text,
                   contact_phone text,
                   public_signup boolean,
                   staff_count bigint,
                   created_at timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT s.id,
       s.name,
       s.slug,
       s.tagline,
       COALESCE(s.contact_phone, ''),
       s.public_signup,
       (SELECT count(*)
        FROM sacco_memberships m
        JOIN roles r ON r.id = m.role_id
        WHERE m.sacco_id = s.id
          AND m.retired_at IS NULL
          AND r.name <> 'customer'),
       s.created_at
FROM saccos s
ORDER BY s.name;
$$;

REVOKE ALL ON FUNCTION platform_sacco_directory() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_sacco_directory() TO tracparc_app;
