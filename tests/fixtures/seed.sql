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
--   test-refresh-grace-0004     -> 3  Grace  (customer)
--   test-refresh-faith-0005     -> 4  Faith  (depot_handler)
-- These are TEST credentials; never load this file into a real database.

BEGIN;

-- Tenants ---------------------------------------------------------------
-- Two SACCOs: one is the everyday tenant, the second exists so multi-SACCO
-- behaviour (a customer who sends through one and receives through another,
-- and a tech admin's cross-SACCO list) is exercised against real different
-- tenants rather than a mocked id.
INSERT INTO saccos (id, name, slug) OVERRIDING SYSTEM VALUE
VALUES (1, 'Test Umoja Shuttle', 'test-umoja-shuttle'),
       (2, 'Test Rift Valley Express', 'test-rift-valley-express');

-- People ----------------------------------------------------------------
-- A person is a GLOBAL identity (D17): the users row carries no SACCO and
-- no role. The belonging lives in sacco_memberships, one row per SACCO the
-- person belongs to.
INSERT INTO users (id, phone, name, onboarding_channel) OVERRIDING SYSTEM VALUE
VALUES
    (1, '+254700000001', 'Amina Otieno', 'seed'),    -- ops manager
    (2, '+254700000002', 'Joseph Kimani', 'seed'),   -- vehicle crew
    (3, '+254700000004', 'Grace Wanjiru', 'seed'),   -- customer
    (4, '+254700000005', 'Faith Achieng', 'seed'),   -- depot handler
    (5, '+254700000006', 'Moses Njoroge', 'seed');   -- TracPrac tech admin

-- Belonging ----------------------------------------------------------------
-- One ACTIVE membership per (person, SACCO): a SACCO staff role is locked
-- to that one SACCO, and a customer holds one membership per SACCO they
-- deal with. Role ids are looked up by NAME so the fixture survives a
-- change to the role seed.
INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, status)
SELECT m.user_id, m.sacco_id, r.id, 'seed', 'active'
FROM (VALUES
    (1, 1::bigint, 'parcel_ops_manager'),
    (2, 1::bigint, 'vehicle_crew'),
    (3, 1::bigint, 'customer'),
    (4, 1::bigint, 'depot_handler')
) AS m(user_id, sacco_id, role_name)
JOIN roles r ON r.name = m.role_name;

-- TracPrac's own staff ------------------------------------------------
-- A tech admin serves EVERY SACCO, so there is no membership to seed: the
-- belonging is to the platform itself (D17). This is also the fixture the
-- scope tests use for the cross-SACCO read.
INSERT INTO platform_staff (user_id, role_id)
SELECT 5, r.id FROM roles r WHERE r.name = 'tech_admin';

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
VALUES (1, 1, 'Nairobi', 'Kisumu', '["Nakuru", "Kericho"]', 'manual'),
       (2, 2, 'Nairobi', 'Mombasa', '["Mtito Andei", "Voi"]', 'manual');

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
