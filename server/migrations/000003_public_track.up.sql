-- ============================================================
-- TracPrac — 000003_public_track.up.sql
-- ============================================================
-- The public projection: what a recipient may see. Runs as owner (bypasses
-- RLS — the caller has no tenant by definition), pinned search_path, and
-- exposes NO actor_id, NO phones, NO names. The timeline shows what
-- happened and when; who did it is staff data and stays behind the login.
CREATE FUNCTION public_track(p_code text)
    RETURNS TABLE (
                      code         text,
                      status       text,
                      last_event   text,
                      last_event_at timestamptz,
                      timeline     jsonb
                  )
    LANGUAGE sql
    SECURITY DEFINER
SET search_path = public
AS $$
SELECT ps.code, ps.status, ps.last_event, ps.last_event_at,
       COALESCE((
                    SELECT jsonb_agg(
                                   jsonb_build_object('event_type', ce.event_type,
                                                      'at', ce.received_at)
                                       ORDER BY ce.received_at, ce.id)
                    FROM custody_events ce
                             JOIN parcels p ON p.id = ce.parcel_id
                    WHERE p.code = ps.code), '[]'::jsonb)
FROM parcel_status ps
WHERE ps.code = p_code;
$$;

REVOKE ALL ON FUNCTION public_track(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_track(text) TO tracparc_app;