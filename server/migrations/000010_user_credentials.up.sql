-- ============================================================
-- TracPrac — 000010_user_credentials.up.sql
-- ============================================================
-- D10 (ANCHOR §17): everyday sign-in is phone + password; the OTP
-- stays for (a) first sign-in, (b) password reset / re-verify (30-day
-- cadence, TRACPARC_REAUTH_MAX_AGE_DAYS) and (c) step-up on sensitive
-- actions (loss report).
--
-- Passwords are NOT pre-tenant infrastructure the way otp_codes is, but
-- the credentials row must likewise be reachable before any tenant
-- context exists (the caller is logging in). Same pattern as 000002:
-- the table carries the leaf policy (deny-all: RLS enabled, no policy,
-- no grants) and narrow SECURITY DEFINER doors do the work. Direct
-- reads/writes by the app role fail; the doors accept exactly a phone
-- or a user id and nothing else.

CREATE TABLE user_credentials (
    user_id              bigint PRIMARY KEY REFERENCES users(id),
    password_hash        text,   -- NULL until the user sets one (first OTP login or reset)
    failed_attempts      int         NOT NULL DEFAULT 0,
    locked_until         timestamptz,
    last_otp_verified_at timestamptz,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON user_credentials FROM PUBLIC;
-- deliberately no grants to tracparc_app and no policy: the app role
-- cannot read or write this table at all; the doors below are the only path.

-- Login lookup by phone. LEFT JOIN so a provisioned user without a
-- credentials row yet still resolves (password_hash NULL -> client is
-- told to sign in with a code and set a password). Returns the lockout
-- state so the handler can refuse before touching bcrypt.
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

-- Lookup by user id (password change, my/credentials, refresh-path
-- re-verify check). Same shape, no phone join needed.
CREATE FUNCTION auth_credentials_by_user(p_user_id bigint)
    RETURNS TABLE (password_hash text, last_otp_verified_at timestamptz,
                   failed_attempts int, locked_until timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT c.password_hash, c.last_otp_verified_at,
       coalesce(c.failed_attempts, 0), c.locked_until
FROM user_credentials c
WHERE c.user_id = p_user_id;
$$;

-- OTP verification stamps the re-verification clock. Called by BOTH the
-- normal sign-in verify and the step-up verify.
CREATE FUNCTION auth_touch_otp_verified(p_user_id bigint)
    RETURNS void
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
INSERT INTO user_credentials (user_id, last_otp_verified_at, updated_at)
VALUES (p_user_id, now(), now())
ON CONFLICT (user_id) DO UPDATE
SET last_otp_verified_at = now(), updated_at = now();
$$;

-- Set (or replace) the password. Resets lockout state — a fresh password
-- is proof the caller completed a legitimate verify + set flow.
CREATE FUNCTION auth_set_password(p_user_id bigint, p_hash text)
    RETURNS void
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
INSERT INTO user_credentials (user_id, password_hash, failed_attempts, locked_until, updated_at)
VALUES (p_user_id, p_hash, 0, NULL, now())
ON CONFLICT (user_id) DO UPDATE
SET password_hash = p_hash, failed_attempts = 0, locked_until = NULL, updated_at = now();
$$;

-- Successful password login: clear any failure counter / lock.
CREATE FUNCTION auth_login_success(p_user_id bigint)
    RETURNS void
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
INSERT INTO user_credentials (user_id, failed_attempts, locked_until, updated_at)
VALUES (p_user_id, 0, NULL, now())
ON CONFLICT (user_id) DO UPDATE
SET failed_attempts = 0, locked_until = NULL, updated_at = now();
$$;

-- Failed password login: count the attempt; on the 10th inside the
-- window, lock the account for 15 minutes and reset the counter so the
-- lock — not an ever-growing counter — is the observable state.
CREATE FUNCTION auth_login_failure(p_user_id bigint)
    RETURNS void
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
INSERT INTO user_credentials (user_id, failed_attempts, locked_until, updated_at)
VALUES (p_user_id, 1, NULL, now())
ON CONFLICT (user_id) DO UPDATE
SET failed_attempts = CASE WHEN user_credentials.failed_attempts + 1 >= 10
                           THEN 0
                           ELSE user_credentials.failed_attempts + 1 END,
    locked_until     = CASE WHEN user_credentials.failed_attempts + 1 >= 10
                           THEN now() + interval '15 minutes'
                           ELSE user_credentials.locked_until END,
    updated_at       = now();
$$;

REVOKE ALL ON FUNCTION auth_credentials_by_phone(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_credentials_by_user(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_touch_otp_verified(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_set_password(bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_login_success(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_login_failure(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_credentials_by_phone(text) TO tracparc_app;
GRANT EXECUTE ON FUNCTION auth_credentials_by_user(bigint) TO tracparc_app;
GRANT EXECUTE ON FUNCTION auth_touch_otp_verified(bigint) TO tracparc_app;
GRANT EXECUTE ON FUNCTION auth_set_password(bigint, text) TO tracparc_app;
GRANT EXECUTE ON FUNCTION auth_login_success(bigint) TO tracparc_app;
GRANT EXECUTE ON FUNCTION auth_login_failure(bigint) TO tracparc_app;
