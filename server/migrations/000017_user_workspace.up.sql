-- ============================================================
-- TracPrac — 000017_user_workspace.up.sql
-- ============================================================

-- The working tenant a person last chose (D22).
--
-- D17 lets TracPrac staff serve every SACCO: the session names ONE working
-- SACCO and the switcher moves it. Until now that choice lived only in the
-- access token, so it lasted fifteen minutes: the next refresh minted a
-- session from login_identity's DEFAULT workspace and dropped the admin
-- back to the first SACCO on the platform — mid-task, without a word.
--
-- This row is SESSION STATE, not a credential. It records where the person
-- chose to work, and the door below re-checks that choice every time it is
-- read (still TracPrac staff, still an active member, SACCO still there).
-- A stored row therefore grants nothing on its own: it is a preference that
-- has to survive the same checks a fresh sign-in would pass.
CREATE TABLE user_workspace (
    user_id    bigint PRIMARY KEY REFERENCES users(id),
    scope      text   NOT NULL,
    sacco_id   bigint REFERENCES saccos(id),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_workspace ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON user_workspace FROM PUBLIC;

-- Read the stored workspace — but only while it is STILL valid:
--   platform — the person is still TracPrac staff and the SACCO still exists.
--   tenant   — the person still holds an ACTIVE membership in that SACCO, and
--              the role is the role they hold THERE (memberships change).
--   network  — a customer: their records span every SACCO they belong to.
-- Zero rows means "no stored choice" or "a choice that expired"; the caller
-- then falls back to the sign-in default.
CREATE FUNCTION auth_workspace_of(p_user_id bigint)
    RETURNS TABLE (scope text, sacco_id bigint, role text)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT w.scope,
       w.sacco_id,
       CASE
           WHEN w.scope = 'platform' THEN 'tech_admin'
           WHEN w.scope = 'network'  THEN 'customer'
           ELSE r.name
       END
FROM user_workspace w
         LEFT JOIN sacco_memberships m
                   ON m.user_id = w.user_id
                       AND m.sacco_id = w.sacco_id
                       AND m.retired_at IS NULL
         LEFT JOIN roles r ON r.id = m.role_id
WHERE w.user_id = p_user_id
  AND (w.scope = 'network'
       OR (w.scope = 'platform'
           AND is_platform_staff(p_user_id)
           AND EXISTS (SELECT 1 FROM saccos s WHERE s.id = w.sacco_id))
       OR (w.scope = 'tenant'
           AND r.id IS NOT NULL
           AND EXISTS (SELECT 1 FROM saccos s WHERE s.id = w.sacco_id)));
$$;

REVOKE ALL ON FUNCTION auth_workspace_of(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_workspace_of(bigint) TO tracparc_app;

-- Record the choice. The caller (the switch endpoint) has already proved
-- the person may work there; the door stores it, so the app role never
-- writes the table directly.
CREATE FUNCTION auth_set_workspace(p_user_id bigint, p_scope text, p_sacco_id bigint)
    RETURNS void
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
INSERT INTO user_workspace (user_id, scope, sacco_id)
VALUES (p_user_id, p_scope, NULLIF(p_sacco_id, 0))
ON CONFLICT (user_id) DO UPDATE
    SET scope      = EXCLUDED.scope,
        sacco_id   = EXCLUDED.sacco_id,
        updated_at = now();
$$;

REVOKE ALL ON FUNCTION auth_set_workspace(bigint, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_set_workspace(bigint, text, bigint) TO tracparc_app;
