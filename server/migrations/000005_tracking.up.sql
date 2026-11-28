-- ============================================================
-- TracPrac — 000005_tracking.up.sql
-- ============================================================

-- Composite FK targets, like parcels (C9): vehicle rows referenced by
-- (vehicle_id, sacco_id).
ALTER TABLE vehicles ADD CONSTRAINT vehicles_id_sacco_uq UNIQUE (id, sacco_id);

-- GPS pings from crew devices. Append-only observations: no UPDATE/DELETE
-- grant, like the custody log — but they are NOT the log and may later be
-- subject to a retention policy (open item).
CREATE TABLE vehicle_positions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sacco_id    bigint NOT NULL,
  vehicle_id  bigint NOT NULL,
  lat         double precision NOT NULL,
  lon         double precision NOT NULL,
  recorded_at timestamptz NOT NULL,          -- device time
  received_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (vehicle_id, sacco_id) REFERENCES vehicles (id, sacco_id),
  UNIQUE (vehicle_id, recorded_at)           -- retry-safe ingest (ON CONFLICT)
);
CREATE INDEX vehicle_positions_recent_idx ON vehicle_positions (vehicle_id, recorded_at DESC);

ALTER TABLE vehicle_positions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON vehicle_positions FOR ALL
  USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());
GRANT SELECT, INSERT ON vehicle_positions TO tracparc_app;

-- The vehicle manifest, DERIVED from the log — never stored, so it can
-- never disagree with what happened. A parcel rides the latest vehicle its
-- dispatched event names, until it is released.
CREATE VIEW vehicle_manifest
  WITH (security_invoker = true) AS
SELECT d.vehicle_id, p.id AS parcel_id, p.sacco_id, p.code,
       lh.depot AS last_handoff_depot,
       lh.at    AS last_handoff_at
FROM parcels p
JOIN LATERAL (
  SELECT (ce.payload->>'vehicle_id')::bigint AS vehicle_id
  FROM custody_events ce
  WHERE ce.parcel_id = p.id
    AND ce.event_type = 'dispatched'
    AND ce.payload->>'vehicle_id' IS NOT NULL
  ORDER BY ce.received_at DESC, ce.id DESC
  LIMIT 1
) d ON true
LEFT JOIN LATERAL (
  SELECT ce.payload->>'depot' AS depot, ce.received_at AS at
  FROM custody_events ce
  WHERE ce.parcel_id = p.id AND ce.payload->>'depot' IS NOT NULL
  ORDER BY ce.received_at DESC, ce.id DESC
  LIMIT 1
) lh ON true
WHERE NOT EXISTS (
  SELECT 1 FROM custody_events ce
  WHERE ce.parcel_id = p.id AND ce.event_type = 'released'
);
GRANT SELECT ON vehicle_manifest TO tracparc_app;

-- Everything the tracking answer needs, in one row per parcel.
CREATE VIEW parcel_milestones
  WITH (security_invoker = true) AS
SELECT p.id AS parcel_id, p.sacco_id, p.code,
       r.origin, r.destination, r.stages,
       own.depot AS own_handoff,
       vm.vehicle_id,
       vh.depot  AS vehicle_handoff,
       vp.lat    AS gps_lat,
       vp.lon    AS gps_lon,
       vp.recorded_at AS gps_recorded_at
FROM parcels p
JOIN routes r ON r.id = p.route_id
LEFT JOIN LATERAL (
  SELECT ce.payload->>'depot' AS depot
  FROM custody_events ce
  WHERE ce.parcel_id = p.id AND ce.payload->>'depot' IS NOT NULL
  ORDER BY ce.received_at DESC, ce.id DESC
  LIMIT 1
) own ON true
LEFT JOIN vehicle_manifest vm ON vm.parcel_id = p.id
LEFT JOIN LATERAL (
  SELECT m.last_handoff_depot AS depot
  FROM vehicle_manifest m
  WHERE m.vehicle_id = vm.vehicle_id AND m.last_handoff_depot IS NOT NULL
  ORDER BY m.last_handoff_at DESC
  LIMIT 1
) vh ON true
LEFT JOIN LATERAL (
  SELECT v.lat, v.lon, v.recorded_at
  FROM vehicle_positions v
  WHERE v.vehicle_id = vm.vehicle_id
  ORDER BY v.recorded_at DESC, v.id DESC
  LIMIT 1
) vp ON true;
GRANT SELECT ON parcel_milestones TO tracparc_app;

-- The public door for positions (same family as public_track, §6.4):
-- SECURITY DEFINER, pinned search_path, and NO actor/phone/name — a live
-- location is sensitive, so it carries only what the map needs.
CREATE FUNCTION public_position(p_code text)
RETURNS TABLE (
  origin text, destination text, stages jsonb,
  own_handoff text, vehicle_id bigint, vehicle_handoff text,
  gps_lat double precision, gps_lon double precision,
  gps_recorded_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pm.origin, pm.destination, pm.stages, pm.own_handoff,
         pm.vehicle_id, pm.vehicle_handoff,
         pm.gps_lat, pm.gps_lon, pm.gps_recorded_at
  FROM parcel_milestones pm
  WHERE pm.code = p_code;
$$;
REVOKE ALL ON FUNCTION public_position(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_position(text) TO tracparc_app;

-- New identity sequence (vehicle_positions): see 000004 for why the
-- 000001 sequence grant does not reach it.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;