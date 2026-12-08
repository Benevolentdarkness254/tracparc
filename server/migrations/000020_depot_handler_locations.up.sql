-- ============================================================
-- TracPrac — 000020_depot_handler_locations.up.sql
-- ============================================================
--
-- Depot handler locations: every depot gets optional lat/lon so the
-- client can draw depot pins on the map (D9 branding colours, generic
-- icons), and every depot handler gets an explicit handler→depot
-- assignment (retire-never-delete per D2). An ops manager of the SACCO
-- that owns the depot, or TracPrac tech_admin, controls both.
--
-- Authority is checked in Go (caller is parcel_ops_manager of the
-- depot's SACCO, or tech_admin) before the write runs inside WithTx
-- tenant scope — RLS isolates by sacco_id (D3). The SQL functions are
-- SECURITY DEFINER so a platform admin can touch any tenant, and they
-- re-check authority inside SQL for defense in depth.
--
-- Nothing here is a custody record: depot locations and assignments are
-- reference data, retired never deleted (D2/D8).

-- ---------- 1. Latitude / longitude on depots ----------
ALTER TABLE depots
    ADD COLUMN latitude   double precision      CHECK (latitude   IS NULL OR (latitude   >= -90 AND latitude   <= 90)),
    ADD COLUMN longitude  double precision      CHECK (longitude  IS NULL OR (longitude  >= -180 AND longitude <= 180));

CREATE INDEX depots_location_idx ON depots (latitude, longitude) WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

-- ---------- 2. Depot handler assignments ----------
-- One ACTIVE assignment per handler (partial unique index). A handler
-- assigned to a depot is scoped to that depot's parcels; a handler with
-- no assignment has no depot and therefore no load (D12 analogue for
-- depot staff).
CREATE TABLE depot_handler_assignments (
    id               bigserial PRIMARY KEY,
    handler_user_id  bigint NOT NULL REFERENCES users(id),
    depot_id         bigint NOT NULL REFERENCES depots(id),
    sacco_id         bigint NOT NULL REFERENCES saccos(id),
    assigned_at      timestamptz NOT NULL DEFAULT now(),
    retired_at       timestamptz,
    assigned_by_user_id bigint NOT NULL REFERENCES users(id),
    note             text
);

CREATE UNIQUE INDEX depot_handler_assignments_one_active
    ON depot_handler_assignments (handler_user_id) WHERE retired_at IS NULL;

CREATE INDEX depot_handler_assignments_depot_idx
    ON depot_handler_assignments (depot_id, sacco_id) WHERE retired_at IS NULL;

ALTER TABLE depot_handler_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON depot_handler_assignments FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());

REVOKE ALL ON depot_handler_assignments FROM PUBLIC;
REVOKE ALL ON depot_handler_assignments FROM tracparc_app;
GRANT SELECT, INSERT, UPDATE ON depot_handler_assignments TO tracparc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;

-- ---------- 3. SECURITY DEFINER depot location door ----------
-- Sets lat/lon on a depot. Authority: ops_manager of the depot's SACCO
-- or tech_admin.
CREATE FUNCTION depot_location_set(
    p_depot_id   bigint,
    p_actor_id   bigint,
    p_latitude   double precision,
    p_longitude  double precision,
    p_note       text)
    RETURNS TABLE (
        depot_id   bigint,
        name       text,
        latitude   double precision,
        longitude  double precision)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_depot_sacco bigint;
    v_actor_role  text;
    v_actor_sacco bigint;
BEGIN
    -- Authority: ops_manager of the depot's SACCO, or tech_admin.
    SELECT s.id INTO v_depot_sacco FROM depots d JOIN saccos s ON s.id = d.sacco_id WHERE d.id = p_depot_id;
    IF v_depot_sacco IS NULL THEN
        RAISE EXCEPTION 'depot not found' USING ERRCODE = 'no_data_found';
    END IF;

    SELECT r.name, m.sacco_id INTO v_actor_role, v_actor_sacco
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = p_actor_id AND m.retired_at IS NULL;

    IF v_actor_role = 'tech_admin' THEN
        -- TracPrac staff: no SACCO lock, but the depot must exist (checked above).
    ELSIF v_actor_role = 'parcel_ops_manager' AND v_actor_sacco = v_depot_sacco THEN
        -- Ops manager of the depot's own SACCO.
    ELSE
        RAISE EXCEPTION 'only the ops manager of this depot''s SACCO or TracPrac tech_admin may set a depot location'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    UPDATE depots
       SET latitude  = p_latitude,
           longitude = p_longitude
     WHERE id = p_depot_id;

    RETURN QUERY
    SELECT d.id, d.name, d.latitude, d.longitude
    FROM depots d WHERE d.id = p_depot_id;
END;
$$;

REVOKE ALL ON FUNCTION depot_location_set(bigint, bigint, double precision, double precision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION depot_location_set(bigint, bigint, double precision, double precision, text) TO tracparc_app;

-- ---------- 4. SECURITY DEFINER depot handler assignment doors ----------
CREATE FUNCTION depot_handler_assign(
    p_handler_user_id  bigint,
    p_depot_id         bigint,
    p_actor_id         bigint,
    p_note             text)
    RETURNS TABLE (
        assignment_id bigint,
        handler_user_id  bigint,
        depot_id         bigint,
        status           text,
        assigned_at      timestamptz)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_depot_sacco bigint;
    v_actor_role  text;
    v_actor_sacco bigint;
    v_handler_role text;
BEGIN
    -- Authority: ops_manager of the depot's SACCO, or tech_admin.
    SELECT d.sacco_id INTO v_depot_sacco FROM depots d WHERE d.id = p_depot_id;
    IF v_depot_sacco IS NULL THEN
        RAISE EXCEPTION 'depot not found' USING ERRCODE = 'no_data_found';
    END IF;

    SELECT r.name, m.sacco_id INTO v_actor_role, v_actor_sacco
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = p_actor_id AND m.retired_at IS NULL;

    IF v_actor_role = 'tech_admin' THEN
        -- OK: TracPrac staff serve every SACCO.
    ELSIF v_actor_role = 'parcel_ops_manager' AND v_actor_sacco = v_depot_sacco THEN
        -- OK: ops manager of the depot's own SACCO.
    ELSE
        RAISE EXCEPTION 'only the ops manager of this depot''s SACCO or TracPrac tech_admin may assign depot handlers'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- The handler must be a depot_handler at this SACCO (active membership).
    SELECT r.name INTO v_handler_role
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = p_handler_user_id AND m.sacco_id = v_depot_sacco
      AND m.retired_at IS NULL;
    IF v_handler_role IS NULL THEN
        RAISE EXCEPTION 'that user is not an active depot handler at this SACCO'
            USING ERRCODE = 'check_violation';
    END IF;
    IF v_handler_role <> 'depot_handler' THEN
        RAISE EXCEPTION 'that user is not a depot handler' USING ERRCODE = 'check_violation';
    END IF;

    -- Retire any existing active assignment for this handler (one active at a time).
    UPDATE depot_handler_assignments
       SET retired_at = now()
     WHERE handler_user_id = p_handler_user_id AND retired_at IS NULL;

    INSERT INTO depot_handler_assignments
        (handler_user_id, depot_id, sacco_id, assigned_by_user_id, note)
    VALUES (p_handler_user_id, p_depot_id, v_depot_sacco, p_actor_id, NULLIF(p_note, ''))
    RETURNING id, handler_user_id, depot_id, 'active', assigned_at
    INTO assignment_id, handler_user_id, depot_id, status, assigned_at;

    RETURN QUERY
    SELECT assignment_id, handler_user_id, depot_id, status, assigned_at;
END;
$$;

REVOKE ALL ON FUNCTION depot_handler_assign(bigint, bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION depot_handler_assign(bigint, bigint, bigint, text) TO tracparc_app;

CREATE FUNCTION depot_handler_retire(
    p_assignment_id bigint,
    p_actor_id      bigint,
    p_note          text)
    RETURNS TABLE (
        assignment_id bigint,
        handler_user_id  bigint,
        depot_id         bigint,
        status           text,
        retired_at       timestamptz)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_depot_sacco bigint;
    v_actor_role  text;
    v_actor_sacco bigint;
BEGIN
    -- Authority: ops_manager of the depot's SACCO, or tech_admin.
    SELECT d.sacco_id INTO v_depot_sacco
    FROM depot_handler_assignments a
    JOIN depots d ON d.id = a.depot_id
    WHERE a.id = p_assignment_id;
    IF v_depot_sacco IS NULL THEN
        RAISE EXCEPTION 'assignment not found' USING ERRCODE = 'no_data_found';
    END IF;

    SELECT r.name, m.sacco_id INTO v_actor_role, v_actor_sacco
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = p_actor_id AND m.retired_at IS NULL;

    IF v_actor_role = 'tech_admin' THEN
    ELSIF v_actor_role = 'parcel_ops_manager' AND v_actor_sacco = v_depot_sacco THEN
    ELSE
        RAISE EXCEPTION 'only the ops manager of this depot''s SACCO or TracPrac tech_admin may retire a depot handler assignment'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    UPDATE depot_handler_assignments
       SET retired_at = now()
     WHERE id = p_assignment_id AND retired_at IS NULL;

    RETURN QUERY
    SELECT a.id, a.handler_user_id, a.depot_id, 'retired', a.retired_at
    FROM depot_handler_assignments a WHERE a.id = p_assignment_id;
END;
$$;

REVOKE ALL ON FUNCTION depot_handler_retire(bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION depot_handler_retire(bigint, bigint, text) TO tracparc_app;

CREATE FUNCTION depot_handler_reinstate(
    p_assignment_id bigint,
    p_actor_id      bigint,
    p_note          text)
    RETURNS TABLE (
        assignment_id bigint,
        handler_user_id  bigint,
        depot_id         bigint,
        status           text,
        assigned_at      timestamptz)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
AS $$
DECLARE
    v_depot_sacco bigint;
    v_actor_role  text;
    v_actor_sacco bigint;
BEGIN
    -- Authority: ops_manager of the depot's SACCO, or tech_admin.
    SELECT d.sacco_id INTO v_depot_sacco
    FROM depot_handler_assignments a
    JOIN depots d ON d.id = a.depot_id
    WHERE a.id = p_assignment_id;
    IF v_depot_sacco IS NULL THEN
        RAISE EXCEPTION 'assignment not found' USING ERRCODE = 'no_data_found';
    END IF;

    SELECT r.name, m.sacco_id INTO v_actor_role, v_actor_sacco
    FROM sacco_memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = p_actor_id AND m.retired_at IS NULL;

    IF v_actor_role = 'tech_admin' THEN
    ELSIF v_actor_role = 'parcel_ops_manager' AND v_actor_sacco = v_depot_sacco THEN
    ELSE
        RAISE EXCEPTION 'only the ops manager of this depot''s SACCO or TracPrac tech_admin may reinstate a depot handler assignment'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    UPDATE depot_handler_assignments
       SET retired_at = NULL
     WHERE id = p_assignment_id AND retired_at IS NOT NULL;

    RETURN QUERY
    SELECT a.id, a.handler_user_id, a.depot_id, 'active', a.assigned_at
    FROM depot_handler_assignments a WHERE a.id = p_assignment_id;
END;
$$;

REVOKE ALL ON FUNCTION depot_handler_reinstate(bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION depot_handler_reinstate(bigint, bigint, text) TO tracparc_app;

-- ---------- 5. SECURITY DEFINER read door (cross-tenant, ops manager or tech admin) ----------
CREATE FUNCTION platform_depot_handler_assignments_list(p_sacco_id bigint)
    RETURNS TABLE (
        assignment_id bigint,
        handler_user_id bigint,
        handler_name   text,
        handler_phone  text,
        depot_id       bigint,
        depot_name     text,
        latitude       double precision,
        longitude      double precision,
        assigned_at    timestamptz,
        retired_at     timestamptz,
        status         text)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
AS $$
SELECT a.id,
       a.handler_user_id,
       u.name,
       u.phone,
       a.depot_id,
       d.name,
       d.latitude,
       d.longitude,
       a.assigned_at,
       a.retired_at,
       CASE WHEN a.retired_at IS NULL THEN 'active' ELSE 'retired' END
FROM depot_handler_assignments a
JOIN users u ON u.id = a.handler_user_id
JOIN depots d ON d.id = a.depot_id
WHERE a.sacco_id = p_sacco_id
ORDER BY u.name, d.name;
$$;

REVOKE ALL ON FUNCTION platform_depot_handler_assignments_list(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_depot_handler_assignments_list(bigint) TO tracparc_app;