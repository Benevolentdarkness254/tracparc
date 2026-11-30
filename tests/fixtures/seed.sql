-- ============================================================
-- TracPrac — deterministic test fixture (tests/fixtures/seed.sql)
-- ============================================================
-- Applied to a FRESH tracparc_test database AFTER all migrations.
-- Migrations seed only the 7 roles; everything below is test data whose
-- IDs the integration/system suites and Bruno collection rely on.
--
-- Explicit IDs use OVERRIDING SYSTEM VALUE, and the sequences are then
-- advanced to match (the block at the end of this file): OVERRIDING SYSTEM
-- VALUE suppresses the identity's automatic value but does NOT move the
-- sequence forward, so a seeded table would hand the next INSERT an id that
-- already exists — a duplicate-key crash on the first parcel or the first
-- reference-data import. Run with the OWNER role (psql), not tracparc_app,
-- because the app role is RLS-scoped and cannot see a tenant before
-- app.sacco_id is set.
--
-- Refresh tokens: only SHA-256 HASHES are stored (auth.Hash). The plain
-- values below are deliberately known and fixed so the Bruno JWT env and
-- the integration suite can call POST /v1/auth/refresh without going
-- through OTP (in production DEV_AUTH=false the OTP code is never logged).
--   plain                       -> user
--   test-refresh-amina-0001     -> 1  Amina  (parcel_ops_manager)
--   test-refresh-joseph-0002    -> 2  Joseph (vehicle_crew)
--   test-refresh-grace-0004     -> 3  Grace  (sender)
--   test-refresh-faith-0005     -> 4  Faith  (depot_handler)
-- These are TEST credentials; never load this file into a real database.

BEGIN;

-- Tenant ---------------------------------------------------------------
INSERT INTO saccos (id, name) OVERRIDING SYSTEM VALUE
VALUES (1, 'Test Umoja Shuttle');

-- People ----------------------------------------------------------------
-- Role ids are fixed by the migration seed:
-- 1 sender · 2 recipient · 3 depot_handler · 4 vehicle_crew
-- 5 parcel_ops_manager · 6 observer · 7 tech_admin
INSERT INTO users (id, sacco_id, role_id, phone, name) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 5, '+254700000001', 'Amina Otieno'),    -- ops manager
    (2, 1, 4, '+254700000002', 'Joseph Kimani'),   -- vehicle crew
    (3, 1, 1, '+254700000004', 'Grace Wanjiru'),   -- sender
    (4, 1, 3, '+254700000005', 'Faith Achieng');   -- depot handler

-- Known refresh tokens (SHA-256 of the plain values documented above) ---
INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES
    (1, 'a77d2f0efa68f279cabe84b1acd0decdcb93c489788c9f62659b4f85d21de35b', now() + interval '1 year'),
    (2, '46861cda2eac4bc4ce3e53e7824b1cce05a8a33f602d632b11fa6dd77300417d', now() + interval '1 year'),
    (3, '847b30cfb7870ea0b421617097975b30e7db82e2e952d043810bab3993d77861', now() + interval '1 year'),
    (4, '6d08be7f1eafc76fd52ef3e269ea61993781ce42d121f3060d798a2a623ab891', now() + interval '1 year');

-- Reference data --------------------------------------------------------
INSERT INTO depots (sacco_id, name, source) VALUES
    (1, 'Nairobi', 'manual'), (1, 'Nakuru', 'manual'),
    (1, 'Kericho', 'manual'), (1, 'Kisumu', 'manual');

INSERT INTO routes (id, sacco_id, origin, destination, stages, source) OVERRIDING SYSTEM VALUE
VALUES (1, 1, 'Nairobi', 'Kisumu', '["Nakuru", "Kericho"]', 'manual');

-- Two vehicles: the crew roster assigns crew members to one of them, and a
-- parcel's scope is "the truck this crew member drives" (D12).
INSERT INTO vehicles (id, sacco_id, plate, capacity_kg, source) OVERRIDING SYSTEM VALUE
VALUES (1, 1, 'KDA 123A', 800, 'manual'),
       (2, 1, 'KDB 456B', 1200, 'manual');

INSERT INTO price_rates (sacco_id, destination, size_class, fee, source) VALUES
    (1, 'Kisumu', 'small', 450, 'manual'),
    (1, 'Kisumu', 'medium', 650, 'manual'),
    (1, 'Kisumu', 'large', 950, 'manual');

-- Sequence alignment ----------------------------------------------------
-- Every table's id is an identity column. Inserting an explicit id with
-- OVERRIDING SYSTEM VALUE leaves the identity sequence exactly where it was,
-- so the sequence would hand the next INSERT an id that is already taken
-- (the first row inserted without an explicit id after this fixture would
-- try id 1 and fail with a duplicate-key error on the primary key).
--
-- This block walks every identity column in the schema and advances its
-- sequence to the highest id actually present. It is generic on purpose: a
-- fixture that seeds a new table with explicit ids needs no edit here, and
-- a table the fixture leaves empty keeps its sequence untouched so its
-- first row still gets id 1.
DO $$
DECLARE
    col   record;
    seq   text;
    high  bigint;
BEGIN
    FOR col IN
        SELECT c.table_name, c.column_name
        FROM information_schema.columns c
        JOIN information_schema.tables t
          ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = 'public'
          AND c.is_identity = 'YES'
          AND t.table_type = 'BASE TABLE'
    LOOP
        seq := pg_get_serial_sequence(format('public.%I', col.table_name), col.column_name);
        IF seq IS NULL THEN
            CONTINUE;
        END IF;
        EXECUTE format('SELECT max(%I) FROM public.%I', col.column_name, col.table_name) INTO high;
        IF high IS NOT NULL THEN
            PERFORM setval(seq, high, true);
        END IF;
    END LOOP;
END $$;

COMMIT;
