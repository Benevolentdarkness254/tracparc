-- ============================================================
-- TracPrac — 000018_people_admin.up.sql
-- ============================================================

-- People administration (D24): an administrator may see the people in a
-- SACCO, retire a belonging, restore one, and — TracPrac staff only —
-- stop a person signing in at all.
--
-- Two things make that safe:
--
--   1. NOTHING IS DELETED. D2/D19: custody_events.actor_id points at the
--      person, so a person can never be removed. "Delete" means the
--      belonging is retired (reversible) and, for a sign-in block, the
--      person row is marked retired — which login_identity already refuses
--      (000013 filters `i.retired_at IS NULL`), so the block needs no new
--      rule, only a writer.
--
--   2. EVERY CHANGE IS WRITTEN DOWN. Until now a retirement recorded
--      nobody: the row said WHEN, never WHO. This table is append-only —
--      the app role gets SELECT and INSERT and nothing else, the same
--      treatment import_reports gets — so an administrator's action on a
--      person's access cannot be quietly rewritten afterwards.

CREATE TABLE membership_events (
    id         bigserial PRIMARY KEY,
    sacco_id   bigint NOT NULL REFERENCES saccos(id),
    user_id    bigint NOT NULL REFERENCES users(id),
    actor_id   bigint NOT NULL REFERENCES users(id),
    -- What was done. 'retired'/'reinstated' move a belonging;
    -- 'blocked'/'unblocked' move the person's ability to sign in.
    action     text   NOT NULL
        CHECK (action IN ('retired', 'reinstated', 'blocked', 'unblocked')),
    -- The role the person held here when it happened; NULL when the action
    -- was about sign-in rather than a belonging.
    role       text,
    note       text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX membership_events_sacco_idx ON membership_events (sacco_id, created_at DESC);
CREATE INDEX membership_events_user_idx  ON membership_events (user_id, created_at DESC);

ALTER TABLE membership_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON membership_events FOR ALL
    USING (sacco_id = app_tenant())
    WITH CHECK (sacco_id = app_tenant());

REVOKE ALL ON membership_events FROM PUBLIC;
-- Append-only: no UPDATE, no DELETE, ever.
GRANT SELECT, INSERT ON membership_events TO tracparc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;

-- Block or unblock a person's SIGN-IN.
--
-- This is deliberately a door and not a plain UPDATE: users carries the
-- membership-based RLS policy from 000013 (a tenant sees the people who
-- belong to it), and a sign-in block is a statement about the PERSON, not
-- about one tenant's view of them. The handler proves the caller is
-- TracPrac staff and that the person is in the SACCO being administered;
-- the door does the write and reports the resulting state.
--
-- Zero rows means no such person, so the handler can answer 404 instead of
-- silently doing nothing.
CREATE FUNCTION auth_set_person_retired(p_user_id bigint, p_retired boolean)
    RETURNS TABLE (retired_at timestamptz)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
UPDATE users
SET retired_at = CASE WHEN p_retired THEN now() ELSE NULL END
WHERE id = p_user_id
RETURNING users.retired_at;
$$;

REVOKE ALL ON FUNCTION auth_set_person_retired(bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_set_person_retired(bigint, boolean) TO tracparc_app;

-- The roster has to show people whose belonging here is RETIRED — that is
-- the whole point of a reversible retirement, and an administrator cannot
-- restore what they cannot see.
--
-- users_read (000013) only lets a tenant read people with an ACTIVE
-- membership, so the moment a belonging is retired the person disappears
-- from that tenant's view. This policy widens SELECT, and only SELECT, to
-- "belongs to this tenant now or did before": still strictly inside
-- app_tenant(), still no write, still nothing about people who were never
-- here. Policies are OR-ed, so the active-membership rule is untouched.
CREATE POLICY users_read_retired ON users FOR SELECT
    USING (EXISTS (SELECT 1 FROM sacco_memberships m
                    WHERE m.user_id = users.id
                      AND m.sacco_id = app_tenant()));
