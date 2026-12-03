-- ============================================================
-- TracPrac — 000015_staff_onboarding.up.sql
-- ============================================================
-- D19 (ANCHOR §17): staff onboarding is authorised, never self-served.
--
-- A customer proves the phone is theirs and joins (000014). A SACCO role is
-- different: it is operational authority over other people's parcels, so it
-- is granted by someone who already holds authority:
--
--   * a parcel_ops_manager may invite depot_handler, vehicle_crew and
--     observer for their OWN SACCO;
--   * TracPrac's tech_admin (platform staff, D17) may invite any SACCO role
--     for any SACCO — including parcel_ops_manager;
--   * nobody may invite above their own authority, and tech_admin itself is
--     never a SACCO role: TracPrac provisions its own staff.
--
-- The invitation is a phone-bound, expiring, single-use token. Accepting it
-- still requires an OTP for that phone (purpose 'invitation'), so possession
-- of a forwarded link is not enough. The belonging it creates is source
-- 'invitation'; the person stays a global identity (D17).
--
-- D17's lock is enforced here: a person may hold a staff role at only ONE
-- SACCO. Customer memberships at other SACCOs are unaffected — a customer is
-- the network role.

-- ---------- 1. Invitations ----------
CREATE TABLE staff_invitations (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sacco_id    bigint NOT NULL REFERENCES saccos(id),
    phone       text NOT NULL,
    name        text NOT NULL,
    role_id     bigint NOT NULL REFERENCES roles(id),
    -- Only the hash is stored. The plain token is shown once, at creation,
    -- and travels in the invite link; a database leak must not hand out
    -- working invitations.
    token_hash  text NOT NULL UNIQUE,
    invited_by  bigint NOT NULL REFERENCES users(id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,
    accepted_at timestamptz,
    accepted_by bigint REFERENCES users(id),
    revoked_at  timestamptz,
    revoked_by  bigint REFERENCES users(id)
);

-- One PENDING invitation per phone per SACCO: re-inviting a person replaces
-- nothing, it collides, and the admin revokes first. Accepted/revoked rows
-- stay as history (D2: retire, never delete).
CREATE UNIQUE INDEX staff_invitations_pending_uq
    ON staff_invitations (sacco_id, phone)
    WHERE accepted_at IS NULL AND revoked_at IS NULL;

ALTER TABLE staff_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON staff_invitations FOR ALL
  USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());

-- The belonging remembers which invitation created it.
ALTER TABLE sacco_memberships
    ADD CONSTRAINT sacco_memberships_invitation_fk
    FOREIGN KEY (invitation_id) REFERENCES staff_invitations(id);

-- ---------- 2. OTP purpose ----------
-- 'invitation' keeps the acceptance exchange apart from sign-in and signup.
-- A code issued to accept an invitation cannot sign in, and vice versa.
ALTER TABLE otp_codes DROP CONSTRAINT otp_codes_purpose_check;
ALTER TABLE otp_codes ADD CONSTRAINT otp_codes_purpose_check
    CHECK (purpose IN ('signin','signup','invitation'));

-- ---------- 3. Doors ----------
-- An invitee has no session and no tenant, so reading the invitation behind
-- a token needs a SECURITY DEFINER door. The token hash is the capability;
-- the door exposes only the invitee's own invitation.
CREATE FUNCTION staff_invitation_lookup(p_token_hash text)
    RETURNS TABLE (id bigint, sacco_id bigint, sacco_name text, phone text,
                   name text, role text, expires_at timestamptz,
                   accepted_at timestamptz, revoked_at timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
    SELECT i.id, i.sacco_id, s.name, i.phone, i.name, r.name,
           i.expires_at, i.accepted_at, i.revoked_at
    FROM staff_invitations i
    JOIN saccos s ON s.id = i.sacco_id
    JOIN roles r ON r.id = i.role_id
    WHERE i.token_hash = p_token_hash;
$$;

-- staff_invitation_accept turns an accepted invitation into a belonging.
-- The caller has already proved the phone with the 'invitation' OTP; this
-- door owns the write, the single-use guard and the D17 one-SACCO lock.
--
-- It runs in one transaction: a concurrent acceptance blocks on FOR UPDATE,
-- then sees accepted_at and refuses.
CREATE FUNCTION staff_invitation_accept(p_token_hash text, p_name text)
    RETURNS TABLE (out_user_id bigint, out_sacco_id bigint, out_role text,
                   out_created boolean)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_inv        staff_invitations%ROWTYPE;
    v_user_id    bigint;
    v_role       text;
    v_retired    timestamptz;
    v_membership bigint;
    v_created    boolean := false;
BEGIN
    SELECT * INTO v_inv FROM staff_invitations i
     WHERE i.token_hash = p_token_hash
     FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invitation not found' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_inv.revoked_at IS NOT NULL THEN
        RAISE EXCEPTION 'invitation revoked' USING ERRCODE = 'check_violation';
    END IF;
    IF v_inv.accepted_at IS NOT NULL THEN
        RAISE EXCEPTION 'invitation already accepted' USING ERRCODE = 'check_violation';
    END IF;
    IF v_inv.expires_at <= now() THEN
        RAISE EXCEPTION 'invitation expired' USING ERRCODE = 'check_violation';
    END IF;

    SELECT r.name INTO v_role FROM roles r WHERE r.id = v_inv.role_id;

    -- The person. A returning person keeps their identity and name; the
    -- invitation never renames an existing account.
    INSERT INTO users (phone, name, onboarding_channel)
    VALUES (v_inv.phone, COALESCE(NULLIF(trim(p_name), ''), v_inv.name), 'staff_invite')
    ON CONFLICT (phone) DO NOTHING
    RETURNING id INTO v_user_id;

    IF v_user_id IS NULL THEN
        SELECT u.id, u.retired_at INTO v_user_id, v_retired
        FROM users u WHERE u.phone = v_inv.phone;
        IF v_retired IS NOT NULL THEN
            RAISE EXCEPTION 'identity is retired' USING ERRCODE = 'check_violation';
        END IF;
    ELSE
        v_created := true;
    END IF;

    -- D17: a staff role is locked to one SACCO. A customer membership
    -- elsewhere is fine; another STAFF membership is not.
    IF v_role <> 'customer' AND EXISTS (
        SELECT 1
        FROM sacco_memberships m
        JOIN roles r ON r.id = m.role_id
        WHERE m.user_id = v_user_id
          AND m.sacco_id <> v_inv.sacco_id
          AND m.retired_at IS NULL
          AND r.name <> 'customer'
    ) THEN
        RAISE EXCEPTION 'person already holds a staff role at another SACCO'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT m.id INTO v_membership
    FROM sacco_memberships m
    WHERE m.user_id = v_user_id AND m.sacco_id = v_inv.sacco_id
      AND m.retired_at IS NULL;

    IF v_membership IS NULL THEN
        INSERT INTO sacco_memberships
            (user_id, sacco_id, role_id, source, status, invitation_id)
        VALUES (v_user_id, v_inv.sacco_id, v_inv.role_id, 'invitation', 'active', v_inv.id)
        RETURNING id INTO v_membership;
        v_created := true;
    ELSE
        -- An existing belonging is promoted/demoted to the invited role.
        -- The invitation is the authorisation for exactly this change.
        UPDATE sacco_memberships
           SET role_id = v_inv.role_id,
               source = 'invitation',
               invitation_id = v_inv.id
         WHERE id = v_membership;
    END IF;

    UPDATE staff_invitations
       SET accepted_at = now(), accepted_by = v_user_id
     WHERE id = v_inv.id;

    RETURN QUERY SELECT v_user_id, v_inv.sacco_id, v_role, v_created;
END;
$$;

REVOKE ALL ON FUNCTION staff_invitation_lookup(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION staff_invitation_accept(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff_invitation_lookup(text) TO tracparc_app;
GRANT EXECUTE ON FUNCTION staff_invitation_accept(text, text) TO tracparc_app;

-- The table itself is only reachable inside a tenant transaction (RLS), so
-- invite/list/revoke are ordinary app-role writes. The doors above exist
-- because acceptance happens before any tenant exists.
GRANT SELECT, INSERT, UPDATE ON staff_invitations TO tracparc_app;
GRANT USAGE, SELECT ON SEQUENCE staff_invitations_id_seq TO tracparc_app;
