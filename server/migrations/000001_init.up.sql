-- ============================================================
-- TracPrac — 000001_init.up.sql
-- ============================================================

-- ---------- 1. Tenancy root and identity ----------

CREATE TABLE saccos (
                        id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                        name       text NOT NULL UNIQUE,
                        created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles (
                       id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                       name text NOT NULL UNIQUE
);

INSERT INTO roles (name) VALUES
                             ('sender'), ('recipient'), ('depot_handler'), ('vehicle_crew'),
                             ('parcel_ops_manager'), ('observer'), ('tech_admin');

CREATE TABLE users (
                       id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                       sacco_id   bigint NOT NULL REFERENCES saccos(id),
                       role_id    bigint NOT NULL REFERENCES roles(id),
                       phone      text NOT NULL UNIQUE,          -- E.164; also the notification address
                       name       text NOT NULL,
                       created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
                                id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                                user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                token      text NOT NULL UNIQUE,
                                expires_at timestamptz NOT NULL
);

-- ---------- 2. Reference data (config mirror) ----------
-- Provenance per decision D2: source · external_id · imported_at ·
-- imported_by · retired_at. Rows are RETIRED, never deleted.

CREATE TABLE depots (
                        id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                        sacco_id    bigint NOT NULL REFERENCES saccos(id),
                        name        text NOT NULL,
                        source      text NOT NULL CHECK (source IN ('api','file','manual')),
                        external_id text,
                        imported_at timestamptz NOT NULL DEFAULT now(),
                        imported_by bigint REFERENCES users(id),
                        retired_at  timestamptz
);

CREATE TABLE routes (
                        id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                        sacco_id    bigint NOT NULL REFERENCES saccos(id),
                        origin      text NOT NULL,
                        destination text NOT NULL,
                        stages      jsonb NOT NULL DEFAULT '[]',   -- ordered stage names, >= 2
                        source      text NOT NULL CHECK (source IN ('api','file','manual')),
                        external_id text,
                        imported_at timestamptz NOT NULL DEFAULT now(),
                        imported_by bigint REFERENCES users(id),
                        retired_at  timestamptz,
                        CHECK (origin <> destination)
);

CREATE TABLE vehicles (
                          id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                          sacco_id     bigint NOT NULL REFERENCES saccos(id),
                          plate        text NOT NULL,
                          capacity_kg  numeric(8,2),
                          source       text NOT NULL CHECK (source IN ('api','file','manual')),
                          external_id  text,
                          imported_at  timestamptz NOT NULL DEFAULT now(),
                          imported_by  bigint REFERENCES users(id),
                          retired_at   timestamptz
);

CREATE TABLE crew_members (
                              id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                              sacco_id    bigint NOT NULL REFERENCES saccos(id),
                              user_id     bigint NOT NULL REFERENCES users(id),
                              name        text NOT NULL,
                              source      text NOT NULL CHECK (source IN ('api','file','manual')),
                              external_id text,
                              imported_at timestamptz NOT NULL DEFAULT now(),
                              imported_by bigint REFERENCES users(id),
                              retired_at  timestamptz
);

-- Rates are destination x size_class -> fee. A missing cell blocks
-- dispatch, so completeness is enforced at activation time (app layer).
CREATE TABLE price_rates (
                             id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                             sacco_id    bigint NOT NULL REFERENCES saccos(id),
                             destination text NOT NULL,
                             size_class  text NOT NULL CHECK (size_class IN ('small','medium','large')),
                             fee         numeric(10,2) NOT NULL CHECK (fee >= 0),
                             source      text NOT NULL CHECK (source IN ('api','file','manual')),
                             external_id text,
                             imported_at timestamptz NOT NULL DEFAULT now(),
                             imported_by bigint REFERENCES users(id),
                             retired_at  timestamptz
);

-- Only one ACTIVE row per natural key: partial unique indexes.
CREATE UNIQUE INDEX depots_active_name_uq
    ON depots (sacco_id, lower(name)) WHERE retired_at IS NULL;
CREATE UNIQUE INDEX routes_active_uq
    ON routes (sacco_id, origin, destination) WHERE retired_at IS NULL;
CREATE UNIQUE INDEX vehicles_active_plate_uq
    ON vehicles (sacco_id, plate) WHERE retired_at IS NULL;
CREATE UNIQUE INDEX crew_active_user_uq
    ON crew_members (sacco_id, user_id) WHERE retired_at IS NULL;
CREATE UNIQUE INDEX rates_active_uq
    ON price_rates (sacco_id, destination, size_class) WHERE retired_at IS NULL;

-- Re-import reconciles on the SACCO's own key (may be NULL = manual).
CREATE UNIQUE INDEX depots_external_uq   ON depots   (sacco_id, source, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX routes_external_uq   ON routes   (sacco_id, source, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX vehicles_external_uq ON vehicles (sacco_id, source, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX crew_external_uq     ON crew_members (sacco_id, source, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX rates_external_uq    ON price_rates (sacco_id, source, external_id) WHERE external_id IS NOT NULL;

-- ---------- 3. Parcel lifecycle ----------

CREATE TABLE parcels (
                         id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                         sacco_id        bigint NOT NULL REFERENCES saccos(id),
                         code            text NOT NULL UNIQUE,     -- GLOBAL (C5): public tracking has no tenant
                         route_id        bigint NOT NULL REFERENCES routes(id),
                         sender_name     text NOT NULL,
                         sender_phone    text NOT NULL,
                         recipient_name  text NOT NULL,
                         recipient_phone text NOT NULL,
                         created_at      timestamptz NOT NULL DEFAULT now(),
                         UNIQUE (id, sacco_id)                     -- composite target for child FKs (C9)
);

CREATE TABLE bookings (
                          id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                          sacco_id             bigint NOT NULL,
                          parcel_id            bigint NOT NULL,
                          code                 text NOT NULL UNIQUE,
                          size_class           text NOT NULL CHECK (size_class IN ('small','medium','large')),
                          charge               numeric(10,2) NOT NULL CHECK (charge >= 0),
                          payment_confirmed_at timestamptz,
                          FOREIGN KEY (parcel_id, sacco_id) REFERENCES parcels (id, sacco_id)
);

-- ---------- 4. The custody log (system of record) ----------

CREATE TABLE custody_events (
                                id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                                event_uuid  uuid NOT NULL UNIQUE,          -- client-generated; idempotency key (C2)
                                sacco_id    bigint NOT NULL,
                                parcel_id   bigint NOT NULL,
                                event_type  text NOT NULL CHECK (event_type IN (
                                                                                'registered','price_confirmed','payment_confirmed','id_issued',
                                                                                'dispatched','in_transit','arrived','released')),
                                actor_id    bigint NOT NULL REFERENCES users(id),
                                captured_at timestamptz NOT NULL,          -- device time (evidence only)
                                received_at timestamptz NOT NULL DEFAULT now(),  -- server time; governs the log
                                payload     jsonb NOT NULL DEFAULT '{}',
                                FOREIGN KEY (parcel_id, sacco_id) REFERENCES parcels (id, sacco_id)
);

CREATE INDEX custody_events_parcel_idx ON custody_events (parcel_id, received_at, id);
CREATE INDEX custody_events_sacco_idx  ON custody_events (sacco_id, received_at);

-- ---------- 5. Notifications, complaints, CRM ----------

CREATE TABLE notifications (
                               id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                               sacco_id        bigint NOT NULL,
                               parcel_id       bigint NOT NULL,
                               channel         text NOT NULL CHECK (channel IN ('app','sms','ussd')),
                               recipient       text NOT NULL,
                               status          text NOT NULL DEFAULT 'pending'
                                   CHECK (status IN ('pending','sent','failed')),
                               attempts        int NOT NULL DEFAULT 0,
                               created_at      timestamptz NOT NULL DEFAULT now(),
                               last_attempt_at timestamptz,
                               FOREIGN KEY (parcel_id, sacco_id) REFERENCES parcels (id, sacco_id)
);

CREATE TABLE complaints (
                            id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                            sacco_id    bigint NOT NULL,
                            parcel_id   bigint NOT NULL,
                            raised_by   bigint NOT NULL REFERENCES users(id),
                            assigned_to bigint REFERENCES users(id),
                            status      text NOT NULL DEFAULT 'open'
                                CHECK (status IN ('open','assigned','responded','closed')),
                            resolution  text,
                            created_at  timestamptz NOT NULL DEFAULT now(),
                            FOREIGN KEY (parcel_id, sacco_id) REFERENCES parcels (id, sacco_id)
);

CREATE TABLE loyalty_accounts (
                                  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                                  sacco_id bigint NOT NULL REFERENCES saccos(id),
                                  user_id  bigint NOT NULL REFERENCES users(id),
                                  points   int NOT NULL DEFAULT 0,
                                  tier     text NOT NULL DEFAULT 'standard',
                                  UNIQUE (sacco_id, user_id)
);

CREATE TABLE loyalty_entries (
                                 id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                                 account_id bigint NOT NULL REFERENCES loyalty_accounts(id),
                                 delta      int NOT NULL,
                                 reason     text NOT NULL,
                                 created_at timestamptz NOT NULL DEFAULT now()
);

-- The app role gets no UPDATE/DELETE; the trigger makes the rule hold
-- even for the owner. GRANTs live here so the order is certain:
-- grant first, then carve out the custody log.
GRANT USAGE ON SCHEMA public TO tracparc_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO tracparc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;

CREATE FUNCTION custody_events_no_mutate() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'custody_events is append-only: % rejected', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER custody_events_append_only
    BEFORE UPDATE OR DELETE ON custody_events
  FOR EACH ROW EXECUTE FUNCTION custody_events_no_mutate();

REVOKE UPDATE, DELETE ON custody_events FROM PUBLIC;
REVOKE UPDATE, DELETE ON custody_events FROM tracparc_app;

-- C8/C10: every tenant table gets RLS; the policy compares against the
-- transaction-local setting the API sets.
CREATE FUNCTION app_tenant() RETURNS bigint AS $$
DECLARE v text;
BEGIN
  v := current_setting('app.sacco_id', true);
  IF v IS NULL OR v = '' THEN
    RAISE EXCEPTION
      'tenant context missing: run inside a transaction with SELECT set_config(''app.sacco_id'', $1, true)';
END IF;
RETURN v::bigint;
END;
$$ LANGUAGE plpgsql STABLE;

-- The tenant row itself is scoped too: a SACCO must not see who else is
-- onboarded. SACCO *creation* is the one write that happens through the
-- maintenance role (onboarding), never the request path.
ALTER TABLE saccos ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON saccos FOR ALL
  USING (id = app_tenant()) WITH CHECK (id = app_tenant());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','depots','routes','vehicles','crew_members','price_rates',
    'parcels','bookings','custody_events','notifications','complaints',
    'loyalty_accounts'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
EXECUTE format(
        'CREATE POLICY tenant_isolation ON %I FOR ALL '
            'USING (sacco_id = app_tenant()) '
            'WITH CHECK (sacco_id = app_tenant())', t);
END LOOP;
END $$;

-- Leaf tables: tenancy inherited from the parent.
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON refresh_tokens FOR ALL
  USING (EXISTS (SELECT 1 FROM users u
                 WHERE u.id = refresh_tokens.user_id AND u.sacco_id = app_tenant()))
  WITH CHECK (EXISTS (SELECT 1 FROM users u
                 WHERE u.id = refresh_tokens.user_id AND u.sacco_id = app_tenant()));

ALTER TABLE loyalty_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON loyalty_entries FOR ALL
  USING (EXISTS (SELECT 1 FROM loyalty_accounts la
                 WHERE la.id = loyalty_entries.account_id AND la.sacco_id = app_tenant()))
  WITH CHECK (EXISTS (SELECT 1 FROM loyalty_accounts la
                 WHERE la.id = loyalty_entries.account_id AND la.sacco_id = app_tenant()));

-- C3: no status column exists anywhere; this view is the only way status
-- is read. security_invoker keeps the CALLER's RLS in force — a plain
-- view runs as its owner and would bypass tenant isolation entirely.
CREATE VIEW parcel_status
            WITH (security_invoker = true) AS
SELECT p.id          AS parcel_id,
       p.sacco_id    AS sacco_id,
       p.code        AS code,
       e.event_type  AS last_event,
       e.received_at AS last_event_at,
       CASE e.event_type
           WHEN 'registered'        THEN 'registered'
           WHEN 'price_confirmed'   THEN 'registered'
           WHEN 'payment_confirmed' THEN 'registered'
           WHEN 'id_issued'         THEN 'registered'
           WHEN 'dispatched'        THEN 'with_vehicle'
           WHEN 'in_transit'        THEN 'in_transit'
           WHEN 'arrived'           THEN 'at_depot'
           WHEN 'released'          THEN 'delivered'
           END AS status
FROM parcels p
         LEFT JOIN LATERAL (
    SELECT event_type, received_at
    FROM custody_events ce
    WHERE ce.parcel_id = p.id
    ORDER BY ce.received_at DESC, ce.id DESC
        LIMIT 1
) e ON true;
GRANT SELECT ON parcel_status TO tracparc_app;

