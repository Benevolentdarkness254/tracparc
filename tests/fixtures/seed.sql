-- ============================================================
-- TracPrac — deterministic test fixture (tests/fixtures/seed.sql)
-- ============================================================
-- Applied to a FRESH tracparc_test database AFTER all migrations.
-- Migrations seed only the 7 roles; everything below is test data whose
-- IDs the integration/system suites and Bruno collection rely on.
--
-- Explicit IDs use OVERRIDING SYSTEM VALUE so identity sequences stay
-- aligned: after this fixture the next user is id 5, next parcel id 1,
-- etc. Run with the OWNER role (psql), not tracparc_app, because the app
-- role is RLS-scoped and cannot see a tenant before app.sacco_id is set.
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

INSERT INTO vehicles (id, sacco_id, plate, capacity_kg, source) OVERRIDING SYSTEM VALUE
VALUES (1, 1, 'KDA 123A', 800, 'manual');

INSERT INTO price_rates (sacco_id, destination, size_class, fee, source) VALUES
    (1, 'Kisumu', 'small', 450, 'manual'),
    (1, 'Kisumu', 'medium', 650, 'manual'),
    (1, 'Kisumu', 'large', 950, 'manual');

COMMIT;
