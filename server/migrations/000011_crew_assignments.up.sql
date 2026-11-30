-- ============================================================
-- TracPrac — 000011_crew_assignments.up.sql
-- ============================================================
-- D12 (ANCHOR §17): the crew roster. Until now a vehicle crew member's
-- authority was inferred from the custody log — whoever last dispatched a
-- parcel owned that truck. That inference is too weak to be an authority:
-- it makes "which truck is this person driving" a side effect of the day's
-- work, and it gives a crew member with no truck access to every dispatched
-- parcel until the first one narrows it down.
--
-- So the roster is stated, not inferred: depot staff (or an ops manager)
-- assign a crew member to a vehicle, and that assignment is what scopes
-- their custody authority (custody.CrewVehicle).
--
-- Rows are RETIRED, never deleted (the D2 rule): an assignment is a fact
-- about who was driving what, and the history of a route is evidence. One
-- ACTIVE assignment per crew member — the partial unique index enforces it
-- at the database, not in the handler.
--
-- Composite FK targets, like parcels (C9) and vehicles (000005): the
-- assignment can only name a person and a vehicle of the SAME tenant.
ALTER TABLE users ADD CONSTRAINT users_id_sacco_uq UNIQUE (id, sacco_id);

CREATE TABLE crew_assignments (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sacco_id    bigint NOT NULL REFERENCES saccos(id),
    user_id     bigint NOT NULL,
    vehicle_id  bigint NOT NULL,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    assigned_by bigint REFERENCES users(id),
    retired_at  timestamptz,
    FOREIGN KEY (user_id, sacco_id) REFERENCES users (id, sacco_id),
    FOREIGN KEY (vehicle_id, sacco_id) REFERENCES vehicles (id, sacco_id)
);

-- One ACTIVE truck per crew member. A second assignment retires the first.
CREATE UNIQUE INDEX crew_assignments_active_uq
    ON crew_assignments (sacco_id, user_id) WHERE retired_at IS NULL;
CREATE INDEX crew_assignments_vehicle_idx
    ON crew_assignments (sacco_id, vehicle_id) WHERE retired_at IS NULL;

ALTER TABLE crew_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON crew_assignments FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());
GRANT SELECT, INSERT, UPDATE ON crew_assignments TO tracparc_app;
