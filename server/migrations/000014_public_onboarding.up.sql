-- ============================================================
-- TracPrac — 000014_public_onboarding.up.sql
-- ============================================================
-- D18 (ANCHOR §17): customers onboard themselves.
--
-- Before this migration a person could only arrive through the reference-data
-- import, an operator's manual entry, or a seed row: every account was
-- provisioned FOR someone. A customer who walks up to a SACCO's counter (or
-- finds its public page) now creates their own account, proves the phone is
-- theirs with an OTP, and joins the SACCO — no invitation, no staff action.
--
-- The public door is narrow on purpose:
--
--   * the SACCO profile is public data (name, slug, tagline, contact phone);
--   * the OTP proves phone ownership, exactly as sign-in does;
--   * the belonging it creates is always the CUSTOMER role, source
--     'self_join', and only for a SACCO that has public signup switched on;
--   * no custody record is created or implied — onboarding is not custody.
--
-- Staff onboarding stays gated (D19, migration 000015): a SACCO role is
-- operational authority, and authority is never self-served.

-- ---------- 1. The public face of a SACCO ----------
-- `slug` is the address of the public profile (/s/<slug> and the QR code).
-- Existing SACCOs are backfilled from their name; the id suffix resolves the
-- rare collision (two names can slugify to the same string).
ALTER TABLE saccos
    ADD COLUMN slug          text,
    ADD COLUMN tagline       text NOT NULL DEFAULT '',
    ADD COLUMN contact_phone text,
    -- Off by default? No: these are existing, already-operating SACCOs.
    -- A new SACCO is provisioned with signup ON and may turn it off.
    ADD COLUMN public_signup boolean NOT NULL DEFAULT true;

UPDATE saccos
   SET slug = NULLIF(trim(both '-' FROM
                regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), '');
UPDATE saccos SET slug = 'sacco-' || id WHERE slug IS NULL;
WITH ranked AS (
    SELECT id, slug,
           row_number() OVER (PARTITION BY slug ORDER BY id) AS rn
    FROM saccos
)
UPDATE saccos s
   SET slug = ranked.slug || '-' || s.id
  FROM ranked
 WHERE ranked.id = s.id AND ranked.rn > 1;

ALTER TABLE saccos ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX saccos_slug_uq ON saccos (slug);

-- ---------- 2. OTP issue policy ----------
-- One live code per phone (the primary key) already. What was missing is a
-- cost: anybody could hammer /v1/auth/otp and send unlimited SMS. The
-- policy is per phone — at most 5 codes in a rolling hour, with a 60-second
-- cooldown between requests. The columns make the decision auditable rather
-- than hiding the counters in a process's memory (which a restart forgets).
--
-- `purpose` keeps the two exchanges apart: a code issued to create an
-- account cannot be spent signing in, and vice versa. 'signin' covers both
-- ordinary sign-in and step-up re-verification.
ALTER TABLE otp_codes
    ADD COLUMN purpose      text NOT NULL DEFAULT 'signin'
        CHECK (purpose IN ('signin','signup')),
    ADD COLUMN issued_at    timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN issued_count integer NOT NULL DEFAULT 1
        CHECK (issued_count > 0),
    ADD COLUMN window_start timestamptz NOT NULL DEFAULT now();

-- ---------- 3. The public directory doors ----------
-- Saccos carries tenant RLS, and an anonymous request has no app_tenant().
-- These two SECURITY DEFINER doors are the public projection: five columns,
-- read-only, and only what a SACCO chooses to publish. `public_signup` lets
-- the app show "not accepting new customers" instead of offering a join that
-- will fail.
CREATE FUNCTION public_saccos()
    RETURNS TABLE (id bigint, name text, slug text, tagline text,
                   contact_phone text, public_signup boolean)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT s.id, s.name, s.slug, s.tagline, s.contact_phone, s.public_signup
FROM saccos s
WHERE s.slug IS NOT NULL
ORDER BY s.name;
$$;

REVOKE ALL ON FUNCTION public_saccos() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_saccos() TO tracparc_app;

CREATE FUNCTION public_sacco(p_slug text)
    RETURNS TABLE (id bigint, name text, slug text, tagline text,
                   contact_phone text, public_signup boolean)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT s.id, s.name, s.slug, s.tagline, s.contact_phone, s.public_signup
FROM saccos s
WHERE s.slug = p_slug;
$$;

REVOKE ALL ON FUNCTION public_sacco(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_sacco(text) TO tracparc_app;

-- ---------- 4. Self-signup and joining ----------
-- signup_customer creates the person (once per phone, for the whole
-- platform) and their CUSTOMER belonging at the SACCO. A returning person
-- keeps their existing identity and name; the door never overwrites a name
-- from a public form. If they already belong to this SACCO their existing
-- role is returned untouched — signup must never demote a staff member who
-- also uses the SACCO as a customer.
--
-- The person row is created here, through the door, because the app role has
-- no INSERT policy on users (D17). This is the public path into that table.
CREATE FUNCTION signup_customer(p_phone text, p_name text, p_sacco_id bigint,
                                p_consent_version text)
    RETURNS TABLE (signup_user_id bigint, sacco_id bigint, role text, created boolean)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_public   boolean;
    v_user_id  bigint;
    v_created  boolean := false;
    v_role_id  bigint;
    v_role     text;
    v_retired  timestamptz;
    v_membership_id bigint;
BEGIN
    SELECT s.public_signup INTO v_public FROM saccos s WHERE s.id = p_sacco_id;
    IF v_public IS NULL THEN
        RAISE EXCEPTION 'SACCO not found' USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT v_public THEN
        RAISE EXCEPTION 'SACCO is not accepting new customers'
            USING ERRCODE = 'check_violation';
    END IF;

    -- The person. ON CONFLICT turns a concurrent/returning signup into a
    -- read of the identity that already exists.
    INSERT INTO users (phone, name, onboarding_channel, consented_at, consent_version)
    VALUES (p_phone, p_name, 'self_signup', now(), NULLIF(p_consent_version, ''))
    ON CONFLICT (phone) DO NOTHING
    RETURNING id INTO v_user_id;

    IF v_user_id IS NULL THEN
        SELECT u.id, u.retired_at INTO v_user_id, v_retired
        FROM users u WHERE u.phone = p_phone;
        IF v_retired IS NOT NULL THEN
            RAISE EXCEPTION 'identity is retired' USING ERRCODE = 'check_violation';
        END IF;
    ELSE
        v_created := true;
    END IF;

    -- The belonging. An active one already there wins: no role change, no
    -- duplicate.
    SELECT r.name INTO v_role
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = v_user_id AND m.sacco_id = p_sacco_id
      AND m.retired_at IS NULL;

    IF v_role IS NOT NULL THEN
        RETURN QUERY SELECT v_user_id, p_sacco_id, v_role, false;
        RETURN;
    END IF;

    SELECT id INTO v_role_id FROM roles WHERE name = 'customer';
    INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, status)
    VALUES (v_user_id, p_sacco_id, v_role_id, 'self_join', 'active')
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_membership_id;

    -- A concurrent join may have won the insert; read the role that now
    -- exists rather than assuming ours landed.
    SELECT r.name INTO v_role
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = v_user_id AND m.sacco_id = p_sacco_id
      AND m.retired_at IS NULL;

    -- "created" means "something new was written" — the person or the
    -- belonging. A returning person joining a second SACCO is still a
    -- created relationship.
    RETURN QUERY SELECT v_user_id, p_sacco_id, v_role,
                        v_created OR v_membership_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION signup_customer(text, text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION signup_customer(text, text, bigint, text) TO tracparc_app;

-- join_sacco is the same belonging write for an ALREADY signed-in customer:
-- the join button on a SACCO's public page, and the automatic belonging a
-- first parcel creates ('transaction'). It never changes an existing role.
CREATE FUNCTION join_sacco(p_user_id bigint, p_sacco_id bigint, p_source text)
    RETURNS TABLE (sacco_id bigint, role text, created boolean)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_public  boolean;
    v_role_id bigint;
    v_role    text;
    v_new_id  bigint;
BEGIN
    IF p_source NOT IN ('self_join', 'transaction') THEN
        RAISE EXCEPTION 'unknown join source %', p_source
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user_id AND u.retired_at IS NULL) THEN
        RAISE EXCEPTION 'unknown person' USING ERRCODE = 'no_data_found';
    END IF;

    SELECT s.public_signup INTO v_public FROM saccos s WHERE s.id = p_sacco_id;
    IF v_public IS NULL THEN
        RAISE EXCEPTION 'SACCO not found' USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT v_public THEN
        RAISE EXCEPTION 'SACCO is not accepting new customers'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT r.name INTO v_role
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = p_user_id AND m.sacco_id = p_sacco_id
      AND m.retired_at IS NULL;
    IF v_role IS NOT NULL THEN
        RETURN QUERY SELECT p_sacco_id, v_role, false;
        RETURN;
    END IF;

    SELECT id INTO v_role_id FROM roles WHERE name = 'customer';
    INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, status)
    VALUES (p_user_id, p_sacco_id, v_role_id, p_source, 'active')
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_new_id;

    SELECT r.name INTO v_role
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = p_user_id AND m.sacco_id = p_sacco_id
      AND m.retired_at IS NULL;

    RETURN QUERY SELECT p_sacco_id, v_role, v_new_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION join_sacco(bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION join_sacco(bigint, bigint, text) TO tracparc_app;
