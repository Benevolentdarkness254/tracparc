-- ============================================================
-- TracPrac — 000002_auth.up.sql
-- ============================================================

-- OTP codes: PRE-identity infrastructure. Deliberately no RLS — rows
-- exist before any tenant context does (the caller is not logged in yet),
-- so an app_tenant() policy would refuse every login in the system. What
-- protects this table instead: codes are stored as SHA-256 hashes, live 5
-- minutes, are single-use, and cap at 5 attempts.
CREATE TABLE otp_codes (
                           phone      text PRIMARY KEY,      -- E.164; one live code per phone
                           code_hash  text NOT NULL,
                           attempts   int  NOT NULL DEFAULT 0,
                           expires_at timestamptz NOT NULL,
                           created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON otp_codes TO tracparc_app;

-- Login must read users BEFORE a tenant context exists (RLS would refuse
-- — app_tenant() raises). This is a SECURITY DEFINER door: it runs as
-- owner, bypassing RLS. It is narrow on purpose — three columns, matching
-- on exactly one phone or one id. Together with the two functions below and
-- public_track (§6.4), these are the only such doors in the system; every
-- new one needs justifying in the report.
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

-- Refresh-token writes are PRE-tenant too (login, session rotation), but
-- refresh_tokens carries the C10 leaf policy from 000001 — a policy that
-- demands a tenant and therefore refuses every login. Two narrow SECURITY
-- DEFINER functions, same justification class as login_identity, keep that
-- policy intact: they run as the owner, accept exactly a user id and a
-- HASH, and do nothing else. The table itself stays RLS-guarded — direct
-- writes by the app role still fail.
CREATE FUNCTION auth_store_refresh_token(p_user_id bigint, p_hash text, p_secs double precision)
    RETURNS void
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
INSERT INTO refresh_tokens (user_id, token, expires_at)
VALUES (p_user_id, p_hash, now() + make_interval(secs => p_secs));
$$;

-- RETURNS TABLE, not RETURNS bigint: a scalar SQL function answers NULL
-- (not zero rows) when the DELETE matches nothing, and NULL cannot be
-- scanned into the handler's int64 — the replay-of-a-used-token path
-- would return 500 until this was TABLE-typed. Zero rows -> ErrNoRows -> 401.
CREATE FUNCTION auth_consume_refresh_token(p_hash text)
    RETURNS TABLE (user_id bigint)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
DELETE FROM refresh_tokens
WHERE token = p_hash AND expires_at > now()
RETURNING user_id;
$$;

REVOKE ALL ON FUNCTION auth_store_refresh_token(bigint, text, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_store_refresh_token(bigint, text, double precision) TO tracparc_app;
REVOKE ALL ON FUNCTION auth_consume_refresh_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_consume_refresh_token(text) TO tracparc_app;