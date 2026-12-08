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

-- ============================================================
-- SACCO registry seed: 20 SACCOs with 100+ users
-- Substantial fixture for SACCO onboarding / registry testing.
-- Each SACCO gets 1 ops manager, 1 depot handler, 1 vehicle crew,
-- and 2 customers = 5 users per SACCO (ids 11-110).
-- ============================================================

-- Tenants ---------------------------------------------------------------
-- 20 additional SACCOs across Kenyan counties (ids 3-22).
INSERT INTO saccos (id, name, slug, tagline, contact_phone, registration_number, county, physical_address, website, email, status, created_at) OVERRIDING SYSTEM VALUE
VALUES
    (3,  'Rift Valley Express',      'rift-valley-express',      'Nakuru to Eldoret, parcel by parcel.',      '+254720000003', 'SACCO/RVR/001', 'Nakuru',      'Moi Avenue, Nakuru',                          'https://riftvalleyexpress.co.ke', 'info@riftvalleyexpress.co.ke', 'active', '2026-11-20 08:00:00+03'),
    (4,  'Coastline Haulers',        'coastline-haulers',        'Mombasa to Malindi, door to door.',         '+254720000004', 'SACCO/CST/002', 'Mombasa',     'Nkrumah Road, Mombasa',                        'https://coastlinehaulers.co.ke',  'ops@coastlinehaulers.co.ke',  'active', '2026-11-20 09:00:00+03'),
    (5,  'Western Transit',          'western-transit',          'Kisumu to Busia, same-day delivery.',       '+254720000005', 'SACCO/WST/003', 'Kisumu',      'Oginga Odinga Road, Kisumu',                   'https://westertransit.co.ke',     'dispatch@westertransit.co.ke', 'active', '2026-11-20 10:00:00+03'),
    (6,  'Nyanza Shuttle',           'nyanza-shuttle',           'Kisumu to Homa Bay, reliable.',             '+254720000006', 'SACCO/NZA/004', 'Kisumu',      'Kisumu Bus Park, Kisumu',                      'https://nyanzashuttle.co.ke',     'info@nyanzashuttle.co.ke',     'active', '2026-11-20 11:00:00+03'),
    (7,  'Central Runners',          'central-runners',          'Nyeri to Nanyuki, fast parcels.',           '+254720000007', 'SACCO/CNR/005', 'Nyeri',       'Kimathi Way, Nyeri',                           'https://centralrunners.co.ke',    'bookings@centralrunners.co.ke','active', '2026-11-20 12:00:00+03'),
    (8,  'Eastern Express',          'eastern-express',          'Embu to Meru, every parcel counts.',        '+254720000008', 'SACCO/EST/006', 'Embu',        'Kenyatta Avenue, Embu',                        'https://easternexpress.co.ke',    'ops@easternexpress.co.ke',     'active', '2026-11-20 13:00:00+03'),
    (9,  'North Rift Couriers',      'north-rift-couriers',      'Eldoret to Kitale, cross-border ready.',    '+254720000009', 'SACCO/NRC/007', 'Uasin Gishu', 'Uganda Road, Eldoret',                         'https://northriftcouriers.co.ke', 'info@northriftcouriers.co.ke', 'active', '2026-11-20 14:00:00+03'),
    (10, 'South Coast Parcels',      'south-coast-parcels',      'Mombasa to Diani, coastal delivery.',       '+254720000010', 'SACCO/SCP/008', 'Mombasa',     'Moi Avenue, Mombasa',                          'https://southcoastparcels.co.ke', 'dispatch@southcoastparcels.co.ke', 'active', '2026-11-20 15:00:00+03'),
    (11, 'Highlands Delivery',       'highlands-delivery',       'Kericho to Sotik, hill routes.',            '+254720000011', 'SACCO/HLD/009', 'Kericho',     'Kenyatta Avenue, Kericho',                     'https://highlandsdelivery.co.ke', 'ops@highlandsdelivery.co.ke',  'active', '2026-11-20 16:00:00+03'),
    (12, 'Lake Basin Logistics',     'lake-basin-logistics',     'Kisumu to Migori, lake routes.',            '+254720000012', 'SACCO/LBL/010', 'Kisumu',      'Kisumu Bus Park, Kisumu',                      'https://lakebasinlogistics.co.ke','info@lakebasinlogistics.co.ke','active', '2026-11-20 17:00:00+03'),
    (13, 'Rift Sacco',               'rift-sacco',               'Nakuru to Nyahururu, highland runs.',       '+254720000013', 'SACCO/RFT/011', 'Nakuru',      'Moi Avenue, Nakuru',                           'https://riftsacco.co.ke',         'bookings@riftsacco.co.ke',     'active', '2026-11-20 18:00:00+03'),
    (14, 'Mt Kenya Express',         'mt-kenya-express',         'Nanyuki to Meru, mountain routes.',         '+254720000014', 'SACCO/MKE/012', 'Nyeri',       'Kenyatta Avenue, Nanyuki',                     'https://mtkenyaexpress.co.ke',    'dispatch@mtkenyaexpress.co.ke','active', '2026-11-20 19:00:00+03'),
    (15, 'Great Rift Couriers',      'great-rift-couriers',      'Nakuru to Kericho, valley routes.',         '+254720000015', 'SACCO/GRC/013', 'Nakuru',      'Moi Avenue, Nakuru',                           'https://greatriftcouriers.co.ke', 'info@greatriftcouriers.co.ke', 'active', '2026-11-20 20:00:00+03'),
    (16, 'Victoria Lake Transport',  'victoria-lake-transport',  'Kisumu to Homa Bay, lake crossing.',        '+254720000016', 'SACCO/VLT/014', 'Kisumu',      'Kisumu Bus Park, Kisumu',                      'https://victorialaketransport.co.ke','ops@victorialaketransport.co.ke','active','2026-11-20 21:00:00+03'),
    (17, 'Mombasa Gateway',          'mombasa-gateway',          'Mombasa to Nairobi, gateway corridor.',     '+254720000017', 'SACCO/MBG/015', 'Mombasa',     'Nkrumah Road, Mombasa',                        'https://mombasagateway.co.ke',    'bookings@mombasagateway.co.ke','active', '2026-11-20 22:00:00+03'),
    (18, 'Eldoret Swift',            'eldoret-swift',            'Eldoret to Kisumu, overnight.',             '+254720000018', 'SACCO/ELS/016', 'Uasin Gishu', 'Uganda Road, Eldoret',                         'https://eldoretswift.co.ke',      'dispatch@eldoretswift.co.ke',  'active', '2026-11-20 23:00:00+03'),
    (19, 'Kericho Highland',         'kericho-highland',         'Kericho to Nakuru, tea route.',             '+254720000019', 'SACCO/KHL/017', 'Kericho',     'Kenyatta Avenue, Kericho',                     'https://kerichohighland.co.ke',   'info@kerichohighland.co.ke',   'active', '2026-11-21 00:00:00+03'),
    (20, 'Nyeri Central',            'nyeri-central',            'Nyeri to Nanyuki, central hub.',            '+254720000020', 'SACCO/NYR/018', 'Nyeri',       'Kimathi Way, Nyeri',                           'https://nyericentral.co.ke',      'ops@nyericentral.co.ke',       'active', '2026-11-21 01:00:00+03'),
    (21, 'Embu Transit',             'embu-transit',             'Embu to Meru, eastern run.',                '+254720000021', 'SACCO/EMB/019', 'Embu',        'Kenyatta Avenue, Embu',                        'https://embutransit.co.ke',       'dispatch@embutransit.co.ke',   'active', '2026-11-21 02:00:00+03'),
    (22, 'Nakuru Express',           'nakuru-express',           'Nakuru to Nairobi, commuter corridor.',     '+254720000022', 'SACCO/NKX/020', 'Nakuru',      'Moi Avenue, Nakuru',                           'https://nakruexpress.co.ke',      'info@nakruexpress.co.ke',      'active', '2026-11-21 03:00:00+03');

-- People ----------------------------------------------------------------
-- 100 users: 5 per SACCO (ids 11-110). Role cycle: ops manager,
-- depot handler, vehicle crew, customer, customer.
INSERT INTO users (id, phone, name, onboarding_channel, source, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (11,  '+254720000011', 'Amina Wanjiru',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (12,  '+254720000012', 'Joseph Ochieng',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (13,  '+254720000013', 'Mary Njeri',        'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (14,  '+254720000014', 'Peter Omondi',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (15,  '+254720000015', 'Grace Wambui',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (16,  '+254720000016', 'Samuel Kiptoo',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (17,  '+254720000017', 'Anne Nduku',        'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (18,  '+254720000018', 'David Mwangi',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (19,  '+254720000019', 'Faith Chebet',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (20,  '+254720000020', 'Brian Otieno',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (21,  '+254720000021', 'Esther Akinyi',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (22,  '+254720000022', 'Kevin Mutua',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (23,  '+254720000023', 'Jane Wanjiku',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (24,  '+254720000024', 'Anthony Karanja',   'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (25,  '+254720000025', 'Mercy Cherono',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (26,  '+254720000026', 'Victor Ochola',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (27,  '+254720000027', 'Dorothy Njeri',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (28,  '+254720000028', 'George Kimani',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (29,  '+254720000029', 'Susan Wambui',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (30,  '+254720000030', 'Francis Kipyegon',  'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (31,  '+254720000031', 'Rose Akinyi',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (32,  '+254720000032', 'Samuel Muthami',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (33,  '+254720000033', 'Hellen Chepngetich','seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (34,  '+254720000034', 'Daniel Otieno',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (35,  '+254720000035', 'Grace Wanjiku',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (36,  '+254720000036', 'James Kiptoo',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (37,  '+254720000037', 'Nancy Wanjiru',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (38,  '+254720000038', 'Michael Ochieng',   'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (39,  '+254720000039', 'Ruth Njeri',        'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (40,  '+254720000040', 'Paul Mwangi',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (41,  '+254720000041', 'Esther Chebet',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (42,  '+254720000042', 'Brian Akinyi',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (43,  '+254720000043', 'Mary Mutua',        'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (44,  '+254720000044', 'Joseph Karanja',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (45,  '+254720000045', 'Dorothy Wambui',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (46,  '+254720000046', 'Victor Kipyegon',   'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (47,  '+254720000047', 'Rose Omondi',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (48,  '+254720000048', 'Samuel Wanjiku',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (49,  '+254720000049', 'Hellen Karanja',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (50,  '+254720000050', 'Daniel Cherono',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (51,  '+254720000051', 'Grace Ochola',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (52,  '+254720000052', 'James Wanjiru',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (53,  '+254720000053', 'Nancy Kiptoo',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (54,  '+254720000054', 'Michael Njeri',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (55,  '+254720000055', 'Ruth Ochieng',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (56,  '+254720000056', 'Paul Muthami',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (57,  '+254720000057', 'Esther Karanja',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (58,  '+254720000058', 'Brian Wanjiku',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (59,  '+254720000059', 'Mary Chebet',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (60,  '+254720000060', 'Joseph Akinyi',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (61,  '+254720000061', 'Dorothy Mutua',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (62,  '+254720000062', 'Victor Karanja',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (63,  '+254720000063', 'Rose Mwangi',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (64,  '+254720000064', 'Samuel Omondi',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (65,  '+254720000065', 'Hellen Ochieng',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (66,  '+254720000066', 'Daniel Wambui',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (67,  '+254720000067', 'Grace Kipyegon',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (68,  '+254720000068', 'James Chebet',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (69,  '+254720000069', 'Nancy Muthami',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (70,  '+254720000070', 'Michael Cherono',   'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (71,  '+254720000071', 'Ruth Ochola',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (72,  '+254720000072', 'Paul Karanja',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (73,  '+254720000073', 'Esther Njeri',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (74,  '+254720000074', 'Brian Wambui',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (75,  '+254720000075', 'Mary Kipyegon',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (76,  '+254720000076', 'Joseph Ochieng',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (77,  '+254720000077', 'Dorothy Mutua',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (78,  '+254720000078', 'Victor Njeri',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (79,  '+254720000079', 'Rose Karanja',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (80,  '+254720000080', 'Samuel Wanjiku',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (81,  '+254720000081', 'Hellen Akinyi',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (82,  '+254720000082', 'Daniel Mwangi',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (83,  '+254720000083', 'Grace Omondi',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (84,  '+254720000084', 'James Kiptoo',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (85,  '+254720000085', 'Nancy Cherono',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (86,  '+254720000086', 'Michael Muthami',   'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (87,  '+254720000087', 'Ruth Karanja',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (88,  '+254720000088', 'Paul Ochieng',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (89,  '+254720000089', 'Esther Mwangi',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (90,  '+254720000090', 'Brian Chebet',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (91,  '+254720000091', 'Mary Ochola',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (92,  '+254720000092', 'Joseph Kiptoo',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (93,  '+254720000093', 'Dorothy Karanja',   'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (94,  '+254720000094', 'Victor Muthami',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (95,  '+254720000095', 'Rose Ochieng',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (96,  '+254720000096', 'Samuel Njeri',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (97,  '+254720000097', 'Hellen Wambui',     'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (98,  '+254720000098', 'Daniel Karanja',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (99,  '+254720000099', 'Grace Ochola',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (100, '+254720000100', 'James Mwangi',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (101, '+254720000101', 'Nancy Akinyi',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (102, '+254720000102', 'Michael Karanja',   'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (103, '+254720000103', 'Ruth Wanjiku',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (104, '+254720000104', 'Paul Njeri',        'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (105, '+254720000105', 'Esther Ochieng',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (106, '+254720000106', 'Brian Mutua',       'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (107, '+254720000107', 'Mary Karanja',      'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (108, '+254720000108', 'Joseph Muthami',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (109, '+254720000109', 'Dorothy Mwangi',    'seed', 'manual', '2026-11-21 08:00:00+03', 5),
    (110, '+254720000110', 'Victor Ochola',     'seed', 'manual', '2026-11-21 08:00:00+03', 5);

-- Belonging ---------------------------------------------------------------
-- One ACTIVE membership per (person, SACCO): 5 roles per SACCO cycled.
INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, external_id, imported_at, imported_by)
SELECT m.user_id, m.sacco_id, r.id, 'seed', m.external_id, '2026-11-21 08:00:00+03', 5
FROM (VALUES
    (11,  3, 'parcel_ops_manager', 'RVR-OM-001'),
    (12,  3, 'depot_handler',      'RVR-DH-001'),
    (13,  3, 'vehicle_crew',       'RVR-VC-001'),
    (14,  3, 'customer',           NULL),
    (15,  3, 'customer',           NULL),
    (16,  4, 'parcel_ops_manager', 'CST-OM-001'),
    (17,  4, 'depot_handler',      'CST-DH-001'),
    (18,  4, 'vehicle_crew',       'CST-VC-001'),
    (19,  4, 'customer',           NULL),
    (20,  4, 'customer',           NULL),
    (21,  5, 'parcel_ops_manager', 'WST-OM-001'),
    (22,  5, 'depot_handler',      'WST-DH-001'),
    (23,  5, 'vehicle_crew',       'WST-VC-001'),
    (24,  5, 'customer',           NULL),
    (25,  5, 'customer',           NULL),
    (26,  6, 'parcel_ops_manager', 'NZA-OM-001'),
    (27,  6, 'depot_handler',      'NZA-DH-001'),
    (28,  6, 'vehicle_crew',       'NZA-VC-001'),
    (29,  6, 'customer',           NULL),
    (30,  6, 'customer',           NULL),
    (31,  7, 'parcel_ops_manager', 'CNR-OM-001'),
    (32,  7, 'depot_handler',      'CNR-DH-001'),
    (33,  7, 'vehicle_crew',       'CNR-VC-001'),
    (34,  7, 'customer',           NULL),
    (35,  7, 'customer',           NULL),
    (36,  8, 'parcel_ops_manager', 'EST-OM-001'),
    (37,  8, 'depot_handler',      'EST-DH-001'),
    (38,  8, 'vehicle_crew',       'EST-VC-001'),
    (39,  8, 'customer',           NULL),
    (40,  8, 'customer',           NULL),
    (41,  9, 'parcel_ops_manager', 'NRC-OM-001'),
    (42,  9, 'depot_handler',      'NRC-DH-001'),
    (43,  9, 'vehicle_crew',       'NRC-VC-001'),
    (44,  9, 'customer',           NULL),
    (45,  9, 'customer',           NULL),
    (46,  10, 'parcel_ops_manager', 'SCP-OM-001'),
    (47,  10, 'depot_handler',      'SCP-DH-001'),
    (48,  10, 'vehicle_crew',       'SCP-VC-001'),
    (49,  10, 'customer',           NULL),
    (50,  10, 'customer',           NULL),
    (51,  11, 'parcel_ops_manager', 'HLD-OM-001'),
    (52,  11, 'depot_handler',      'HLD-DH-001'),
    (53,  11, 'vehicle_crew',       'HLD-VC-001'),
    (54,  11, 'customer',           NULL),
    (55,  11, 'customer',           NULL),
    (56,  12, 'parcel_ops_manager', 'LBL-OM-001'),
    (57,  12, 'depot_handler',      'LBL-DH-001'),
    (58,  12, 'vehicle_crew',       'LBL-VC-001'),
    (59,  12, 'customer',           NULL),
    (60,  12, 'customer',           NULL),
    (61,  13, 'parcel_ops_manager', 'RFT-OM-001'),
    (62,  13, 'depot_handler',      'RFT-DH-001'),
    (63,  13, 'vehicle_crew',       'RFT-VC-001'),
    (64,  13, 'customer',           NULL),
    (65,  13, 'customer',           NULL),
    (66,  14, 'parcel_ops_manager', 'MKE-OM-001'),
    (67,  14, 'depot_handler',      'MKE-DH-001'),
    (68,  14, 'vehicle_crew',       'MKE-VC-001'),
    (69,  14, 'customer',           NULL),
    (70,  14, 'customer',           NULL),
    (71,  15, 'parcel_ops_manager', 'GRC-OM-001'),
    (72,  15, 'depot_handler',      'GRC-DH-001'),
    (73,  15, 'vehicle_crew',       'GRC-VC-001'),
    (74,  15, 'customer',           NULL),
    (75,  15, 'customer',           NULL),
    (76,  16, 'parcel_ops_manager', 'VLT-OM-001'),
    (77,  16, 'depot_handler',      'VLT-DH-001'),
    (78,  16, 'vehicle_crew',       'VLT-VC-001'),
    (79,  16, 'customer',           NULL),
    (80,  16, 'customer',           NULL),
    (81,  17, 'parcel_ops_manager', 'MBG-OM-001'),
    (82,  17, 'depot_handler',      'MBG-DH-001'),
    (83,  17, 'vehicle_crew',       'MBG-VC-001'),
    (84,  17, 'customer',           NULL),
    (85,  17, 'customer',           NULL),
    (86,  18, 'parcel_ops_manager', 'ELS-OM-001'),
    (87,  18, 'depot_handler',      'ELS-DH-001'),
    (88,  18, 'vehicle_crew',       'ELS-VC-001'),
    (89,  18, 'customer',           NULL),
    (90,  18, 'customer',           NULL),
    (91,  19, 'parcel_ops_manager', 'KHL-OM-001'),
    (92,  19, 'depot_handler',      'KHL-DH-001'),
    (93,  19, 'vehicle_crew',       'KHL-VC-001'),
    (94,  19, 'customer',           NULL),
    (95,  19, 'customer',           NULL),
    (96,  20, 'parcel_ops_manager', 'NYR-OM-001'),
    (97,  20, 'depot_handler',      'NYR-DH-001'),
    (98,  20, 'vehicle_crew',       'NYR-VC-001'),
    (99,  20, 'customer',           NULL),
    (100, 20, 'customer',           NULL),
    (101, 21, 'parcel_ops_manager', 'EMB-OM-001'),
    (102, 21, 'depot_handler',      'EMB-DH-001'),
    (103, 21, 'vehicle_crew',       'EMB-VC-001'),
    (104, 21, 'customer',           NULL),
    (105, 21, 'customer',           NULL),
    (106, 22, 'parcel_ops_manager', 'NKX-OM-001'),
    (107, 22, 'depot_handler',      'NKX-DH-001'),
    (108, 22, 'vehicle_crew',       'NKX-VC-001'),
    (109, 22, 'customer',           NULL),
    (110, 22, 'customer',           NULL)
) AS m(user_id, sacco_id, role_name, external_id)
JOIN roles r ON r.name = m.role_name;

-- Reference data ----------------------------------------------------------
-- Per SACCO: depots, routes, vehicles, price_rates (cycling destinations).

INSERT INTO depots (sacco_id, name, source) VALUES
    (3,  'Nakuru Depot', 'manual'), (3,  'Eldoret Depot', 'manual'),
    (4,  'Mombasa Main', 'manual'), (4,  'Malindi Depot', 'manual'),
    (5,  'Kisumu Central', 'manual'), (5,  'Busia Depot', 'manual'),
    (6,  'Kisumu North', 'manual'), (6,  'Homa Bay Depot', 'manual'),
    (7,  'Nyeri Town', 'manual'), (7,  'Nanyuki Depot', 'manual'),
    (8,  'Embu Town', 'manual'), (8,  'Meru Depot', 'manual'),
    (9,  'Eldoret Main', 'manual'), (9,  'Kitale Depot', 'manual'),
    (10, 'Mombasa South', 'manual'), (10, 'Diani Depot', 'manual'),
    (11, 'Kericho Town', 'manual'), (11, 'Sotik Depot', 'manual'),
    (12, 'Kisumu Lake', 'manual'), (12, 'Migori Depot', 'manual'),
    (13, 'Nakuru North', 'manual'), (13, 'Nyahururu Depot', 'manual'),
    (14, 'Nanyuki Main', 'manual'), (14, 'Meru Depot', 'manual'),
    (15, 'Nakuru South', 'manual'), (15, 'Kericho Depot', 'manual'),
    (16, 'Kisumu Port', 'manual'), (16, 'Homa Bay Depot', 'manual'),
    (17, 'Mombasa Gateway', 'manual'), (17, 'Nairobi Depot', 'manual'),
    (18, 'Eldoret Central', 'manual'), (18, 'Kisumu Depot', 'manual'),
    (19, 'Kericho Main', 'manual'), (19, 'Nakuru Depot', 'manual'),
    (20, 'Nyeri Central', 'manual'), (20, 'Nanyuki Depot', 'manual'),
    (21, 'Embu Main', 'manual'), (21, 'Meru Depot', 'manual'),
    (22, 'Nakuru Central', 'manual'), (22, 'Nairobi Depot', 'manual');

INSERT INTO routes (id, sacco_id, origin, destination, stages, source) OVERRIDING SYSTEM VALUE
VALUES
    (3,  3,  'Nakuru',      'Eldoret',      '["Molo", "Kipsigis"]', 'manual'),
    (4,  4,  'Mombasa',     'Malindi',      '["Kilifi", "Mariakani"]', 'manual'),
    (5,  5,  'Kisumu',      'Busia',        '["Ahero", "Kombewa"]', 'manual'),
    (6,  6,  'Kisumu',      'Homa Bay',     '["Oyugis", "Kendu Bay"]', 'manual'),
    (7,  7,  'Nyeri',       'Nanyuki',      '["Naro Moru", "Nanyuki"]', 'manual'),
    (8,  8,  'Embu',        'Meru',         '["Runyenjes", "Maua"]', 'manual'),
    (9,  9,  'Eldoret',     'Kitale',       '["Soy", "Lenginet"]', 'manual'),
    (10, 10, 'Mombasa',     'Diani',        '["Likoni", "Ukunda"]', 'manual'),
    (11, 11, 'Kericho',     'Sotik',        '["Litein", "Bomet"]', 'manual'),
    (12, 12, 'Kisumu',      'Migori',       '["Ahero", "Kisii"]', 'manual'),
    (13, 13, 'Nakuru',      'Nyahururu',    '["Subukia", "Gilgil"]', 'manual'),
    (14, 14, 'Nanyuki',     'Meru',         '["Timau", "Maua"]', 'manual'),
    (15, 15, 'Nakuru',      'Kericho',      '["Molo", "Litein"]', 'manual'),
    (16, 16, 'Kisumu',      'Homa Bay',     '["Ahero", "Oyugis"]', 'manual'),
    (17, 17, 'Mombasa',     'Nairobi',      '["Mariakani", "Voi"]', 'manual'),
    (18, 18, 'Eldoret',     'Kisumu',       '["Kapsabet", "Ahero"]', 'manual'),
    (19, 19, 'Kericho',     'Nakuru',       '["Litein", "Molo"]', 'manual'),
    (20, 20, 'Nyeri',       'Nanyuki',      '["Naro Moru"]', 'manual'),
    (21, 21, 'Embu',        'Meru',         '["Runyenjes", "Maua"]', 'manual'),
    (22, 22, 'Nakuru',      'Nairobi',      '["Gilgil", "Naivasha"]', 'manual');

INSERT INTO vehicles (id, sacco_id, plate, capacity_kg, source) OVERRIDING SYSTEM VALUE
VALUES
    (3,  3, 'KDA 100A', 800, 'manual'), (4,  3, 'KDA 100B', 900, 'manual'),
    (5,  3, 'KDA 100C', 1000,'manual'), (6,  3, 'KDA 100D', 1100,'manual'),
    (7,  4, 'KDB 200A', 800, 'manual'), (8,  4, 'KDB 200B', 900, 'manual'),
    (9,  4, 'KDB 200C', 1000,'manual'), (10, 4, 'KDB 200D', 1200,'manual'),
    (11, 5, 'KDC 300A', 750, 'manual'), (12, 5, 'KDC 300B', 850, 'manual'),
    (13, 5, 'KDC 300C', 950, 'manual'), (14, 5, 'KDC 300D', 1050,'manual'),
    (15, 6, 'KCD 400A', 800, 'manual'), (16, 6, 'KCD 400B', 900, 'manual'),
    (17, 6, 'KCD 400C', 1000,'manual'), (18, 6, 'KCD 400D', 1100,'manual'),
    (19, 7, 'KCE 500A', 700, 'manual'), (20, 7, 'KCE 500B', 800, 'manual'),
    (21, 7, 'KCE 500C', 900, 'manual'), (22, 7, 'KCE 500D', 1000,'manual'),
    (23, 8, 'KCF 600A', 750, 'manual'), (24, 8, 'KCF 600B', 850, 'manual'),
    (25, 8, 'KCF 600C', 950, 'manual'), (26, 8, 'KCF 600D', 1050,'manual'),
    (27, 9, 'KCG 700A', 800, 'manual'), (28, 9, 'KCG 700B', 900, 'manual'),
    (29, 9, 'KCG 700C', 1000,'manual'), (30, 9, 'KCG 700D', 1100,'manual'),
    (31, 10,'KCH 800A', 850, 'manual'), (32, 10,'KCH 800B', 950, 'manual'),
    (33, 10,'KCH 800C', 1050,'manual'), (34, 10,'KCH 800D', 1150,'manual'),
    (35, 11,'KCI 900A', 800, 'manual'), (36, 11,'KCI 900B', 900, 'manual'),
    (37, 11,'KCI 900C', 1000,'manual'), (38, 11,'KCI 900D', 1100,'manual'),
    (39, 12,'KCJ 000A', 800, 'manual'), (40, 12,'KCJ 000B', 900, 'manual'),
    (41, 12,'KCJ 000C', 1000,'manual'), (42, 12,'KCJ 000D', 1100,'manual'),
    (43, 13,'KCK 100A', 800, 'manual'), (44, 13,'KCK 100B', 900, 'manual'),
    (45, 13,'KCK 100C', 1000,'manual'), (46, 13,'KCK 100D', 1100,'manual'),
    (47, 14,'KCL 200A', 750, 'manual'), (48, 14,'KCL 200B', 850, 'manual'),
    (49, 14,'KCL 200C', 950, 'manual'), (50, 14,'KCL 200D', 1050,'manual'),
    (51, 15,'KCM 300A', 800, 'manual'), (52, 15,'KCM 300B', 900, 'manual'),
    (53, 15,'KCM 300C', 1000,'manual'), (54, 15,'KCM 300D', 1200,'manual'),
    (55, 16,'KCN 400A', 750, 'manual'), (56, 16,'KCN 400B', 850, 'manual'),
    (57, 16,'KCN 400C', 950, 'manual'), (58, 16,'KCN 400D', 1050,'manual'),
    (59, 17,'KCO 500A', 800, 'manual'), (60, 17,'KCO 500B', 900, 'manual'),
    (61, 17,'KCO 500C', 1000,'manual'), (62, 17,'KCO 500D', 1200,'manual'),
    (63, 18,'KCP 600A', 850, 'manual'), (64, 18,'KCP 600B', 950, 'manual'),
    (65, 18,'KCP 600C', 1050,'manual'), (66, 18,'KCP 600D', 1150,'manual'),
    (67, 19,'KCQ 700A', 800, 'manual'), (68, 19,'KCQ 700B', 900, 'manual'),
    (69, 19,'KCQ 700C', 1000,'manual'), (70, 19,'KCQ 700D', 1100,'manual'),
    (71, 20,'KCR 800A', 750, 'manual'), (72, 20,'KCR 800B', 850, 'manual'),
    (73, 20,'KCR 800C', 950, 'manual'), (74, 20,'KCR 800D', 1050,'manual'),
    (75, 21,'KCS 900A', 800, 'manual'), (76, 21,'KCS 900B', 900, 'manual'),
    (77, 21,'KCS 900C', 1000,'manual'), (78, 21,'KCS 900D', 1100,'manual'),
    (79, 22,'KCT 000A', 850, 'manual'), (80, 22,'KCT 000B', 950, 'manual'),
    (81, 22,'KCT 000C', 1050,'manual'), (82, 22,'KCT 000D', 1150,'manual');

-- Price rates: small/medium/large per route destination.
INSERT INTO price_rates (sacco_id, destination, size_class, fee, source) VALUES
    (3,  'Eldoret',      'small', 350, 'manual'), (3,  'Eldoret',      'medium', 550, 'manual'), (3,  'Eldoret',      'large', 850, 'manual'),
    (4,  'Malindi',      'small', 400, 'manual'), (4,  'Malindi',      'medium', 650, 'manual'), (4,  'Malindi',      'large', 950, 'manual'),
    (5,  'Busia',        'small', 250, 'manual'), (5,  'Busia',        'medium', 400, 'manual'), (5,  'Busia',        'large', 600, 'manual'),
    (6,  'Homa Bay',     'small', 300, 'manual'), (6,  'Homa Bay',     'medium', 500, 'manual'), (6,  'Homa Bay',     'large', 750, 'manual'),
    (7,  'Nanyuki',      'small', 400, 'manual'), (7,  'Nanyuki',      'medium', 600, 'manual'), (7,  'Nanyuki',      'large', 900, 'manual'),
    (8,  'Meru',         'small', 300, 'manual'), (8,  'Meru',         'medium', 500, 'manual'), (8,  'Meru',         'large', 750, 'manual'),
    (9,  'Kitale',       'small', 350, 'manual'), (9,  'Kitale',       'medium', 550, 'manual'), (9,  'Kitale',       'large', 850, 'manual'),
    (10, 'Diani',        'small', 400, 'manual'), (10, 'Diani',        'medium', 650, 'manual'), (10, 'Diani',        'large', 950, 'manual'),
    (11, 'Sotik',        'small', 250, 'manual'), (11, 'Sotik',        'medium', 400, 'manual'), (11, 'Sotik',        'large', 600, 'manual'),
    (12, 'Migori',       'small', 300, 'manual'), (12, 'Migori',       'medium', 500, 'manual'), (12, 'Migori',       'large', 750, 'manual'),
    (13, 'Nyahururu',    'small', 300, 'manual'), (13, 'Nyahururu',    'medium', 500, 'manual'), (13, 'Nyahururu',    'large', 750, 'manual'),
    (14, 'Meru',         'small', 350, 'manual'), (14, 'Meru',         'medium', 550, 'manual'), (14, 'Meru',         'large', 850, 'manual'),
    (15, 'Kericho',      'small', 250, 'manual'), (15, 'Kericho',      'medium', 400, 'manual'), (15, 'Kericho',      'large', 600, 'manual'),
    (16, 'Homa Bay',     'small', 300, 'manual'), (16, 'Homa Bay',     'medium', 500, 'manual'), (16, 'Homa Bay',     'large', 750, 'manual'),
    (17, 'Nairobi',      'small', 500, 'manual'), (17, 'Nairobi',      'medium', 750, 'manual'), (17, 'Nairobi',      'large', 1100, 'manual'),
    (18, 'Kisumu',       'small', 300, 'manual'), (18, 'Kisumu',       'medium', 500, 'manual'), (18, 'Kisumu',       'large', 750, 'manual'),
    (19, 'Nakuru',       'small', 300, 'manual'), (19, 'Nakuru',       'medium', 500, 'manual'), (19, 'Nakuru',       'large', 750, 'manual'),
    (20, 'Nanyuki',      'small', 400, 'manual'), (20, 'Nanyuki',      'medium', 600, 'manual'), (20, 'Nanyuki',      'large', 900, 'manual'),
    (21, 'Meru',         'small', 300, 'manual'), (21, 'Meru',         'medium', 500, 'manual'), (21, 'Meru',         'large', 750, 'manual'),
    (22, 'Nairobi',      'small', 500, 'manual'), (22, 'Nairobi',      'medium', 750, 'manual'), (22, 'Nairobi',      'large', 1100, 'manual');

-- Crew assignments: the vehicle_crew user is assigned to one vehicle per SACCO.
INSERT INTO crew_assignments (sacco_id, user_id, vehicle_id, assigned_at, assigned_by) VALUES
    (3,  13, 3,  '2026-11-22 08:00:00+03', 11),
    (4,  18, 7,  '2026-11-22 08:00:00+03', 16),
    (5,  23, 11, '2026-11-22 08:00:00+03', 21),
    (6,  28, 15, '2026-11-22 08:00:00+03', 26),
    (7,  33, 19, '2026-11-22 08:00:00+03', 31),
    (8,  38, 23, '2026-11-22 08:00:00+03', 36),
    (9,  43, 27, '2026-11-22 08:00:00+03', 41),
    (10, 48, 31, '2026-11-22 08:00:00+03', 46),
    (11, 53, 35, '2026-11-22 08:00:00+03', 51),
    (12, 58, 39, '2026-11-22 08:00:00+03', 56),
    (13, 63, 43, '2026-11-22 08:00:00+03', 61),
    (14, 68, 47, '2026-11-22 08:00:00+03', 66),
    (15, 73, 51, '2026-11-22 08:00:00+03', 71),
    (16, 78, 55, '2026-11-22 08:00:00+03', 76),
    (17, 83, 59, '2026-11-22 08:00:00+03', 81),
    (18, 88, 63, '2026-11-22 08:00:00+03', 86),
    (19, 93, 67, '2026-11-22 08:00:00+03', 91),
    (20, 98, 71, '2026-11-22 08:00:00+03', 96),
    (21, 103, 75,'2026-11-22 08:00:00+03', 101),
    (22, 108, 79,'2026-11-22 08:00:00+03', 106);

-- Depot locations: lat/lon for every depot (map pins, D9 branding colours).
-- Demo SACCO depots (ids 1-4).
UPDATE depots SET latitude = -1.2921,  longitude =  36.8219 WHERE id = 1; -- Nairobi
UPDATE depots SET latitude = -0.3031,  longitude =  36.0800 WHERE id = 2; -- Nakuru
UPDATE depots SET latitude = -0.3677,  longitude =  35.2789 WHERE id = 3; -- Kericho
UPDATE depots SET latitude = -0.0917,  longitude =  34.7680 WHERE id = 4; -- Kisumu

-- Registry SACCO depots (ids 5-44).
UPDATE depots SET latitude = -0.3031,  longitude =  36.0800 WHERE id = 5;  -- Nakuru Depot
UPDATE depots SET latitude =  0.5143,  longitude =  35.2698 WHERE id = 6;  -- Eldoret Depot
UPDATE depots SET latitude = -4.0545,  longitude =  39.6687 WHERE id = 7;  -- Mombasa Main
UPDATE depots SET latitude = -3.2189,  longitude =  40.1292 WHERE id = 8;  -- Malindi Depot
UPDATE depots SET latitude = -0.0917,  longitude =  34.7680 WHERE id = 9;  -- Kisumu Central
UPDATE depots SET latitude =  0.4569,  longitude =  34.1137 WHERE id = 10; -- Busia Depot
UPDATE depots SET latitude = -0.0917,  longitude =  34.7680 WHERE id = 11; -- Kisumu North
UPDATE depots SET latitude = -0.5193,  longitude =  34.4590 WHERE id = 12; -- Homa Bay Depot
UPDATE depots SET latitude = -0.4219,  longitude =  36.9513 WHERE id = 13; -- Nyeri Town
UPDATE depots SET latitude =  0.0159,  longitude =  37.0694 WHERE id = 14; -- Nanyuki Depot
UPDATE depots SET latitude =  0.5314,  longitude =  37.4578 WHERE id = 15; -- Embu Town
UPDATE depots SET latitude =  0.0491,  longitude =  37.6547 WHERE id = 16; -- Meru Depot
UPDATE depots SET latitude =  0.5143,  longitude =  35.2698 WHERE id = 17; -- Eldoret Main
UPDATE depots SET latitude =  1.0157,  longitude =  34.9762 WHERE id = 18; -- Kitale Depot
UPDATE depots SET latitude = -4.0545,  longitude =  39.6687 WHERE id = 19; -- Mombasa South
UPDATE depots SET latitude = -3.2189,  longitude =  40.1292 WHERE id = 20; -- Diani Depot
UPDATE depots SET latitude = -0.3677,  longitude =  35.2789 WHERE id = 21; -- Kericho Town
UPDATE depots SET latitude = -0.6781,  longitude =  35.2902 WHERE id = 22; -- Sotik Depot
UPDATE depots SET latitude = -0.0917,  longitude =  34.7680 WHERE id = 23; -- Kisumu Lake
UPDATE depots SET latitude = -0.9888,  longitude =  34.4750 WHERE id = 24; -- Migori Depot
UPDATE depots SET latitude = -0.3031,  longitude =  36.0800 WHERE id = 25; -- Nakuru North
UPDATE depots SET latitude =  0.0293,  longitude =  36.3836 WHERE id = 26; -- Nyahururu Depot
UPDATE depots SET latitude =  0.0159,  longitude =  37.0694 WHERE id = 27; -- Nanyuki Main
UPDATE depots SET latitude =  0.0491,  longitude =  37.6547 WHERE id = 28; -- Meru Depot
UPDATE depots SET latitude = -0.3031,  longitude =  36.0800 WHERE id = 29; -- Nakuru South
UPDATE depots SET latitude = -0.3677,  longitude =  35.2789 WHERE id = 30; -- Kericho Depot
UPDATE depots SET latitude = -0.0917,  longitude =  34.7680 WHERE id = 31; -- Kisumu Port
UPDATE depots SET latitude = -0.5193,  longitude =  34.4590 WHERE id = 32; -- Homa Bay Depot
UPDATE depots SET latitude = -4.0545,  longitude =  39.6687 WHERE id = 33; -- Mombasa Gateway
UPDATE depots SET latitude = -1.2921,  longitude =  36.8219 WHERE id = 34; -- Nairobi Depot
UPDATE depots SET latitude =  0.5143,  longitude =  35.2698 WHERE id = 35; -- Eldoret Central
UPDATE depots SET latitude = -0.0917,  longitude =  34.7680 WHERE id = 36; -- Kisumu Depot
UPDATE depots SET latitude = -0.3677,  longitude =  35.2789 WHERE id = 37; -- Kericho Main
UPDATE depots SET latitude = -0.3031,  longitude =  36.0800 WHERE id = 38; -- Nakuru Depot
UPDATE depots SET latitude = -0.4219,  longitude =  36.9513 WHERE id = 39; -- Nyeri Central
UPDATE depots SET latitude =  0.0159,  longitude =  37.0694 WHERE id = 40; -- Nanyuki Depot
UPDATE depots SET latitude =  0.5314,  longitude =  37.4578 WHERE id = 41; -- Embu Main
UPDATE depots SET latitude =  0.0491,  longitude =  37.6547 WHERE id = 42; -- Meru Depot
UPDATE depots SET latitude = -0.3031,  longitude =  36.0800 WHERE id = 43; -- Nakuru Central
UPDATE depots SET latitude = -1.2921,  longitude =  36.8219 WHERE id = 44; -- Nairobi Depot

-- Depot handler assignments: the vehicle_crew user is NOT the depot handler.
-- Each SACCO's depot_handler user (id 12,17,22,...i.e. the 2nd user per SACCO)
-- is assigned to the first depot of that SACCO. Retire-never-delete per D2.
INSERT INTO depot_handler_assignments (sacco_id, handler_user_id, depot_id, assigned_at, assigned_by_user_id) VALUES
    (3,  12, 5,  '2026-11-22 08:00:00+03', 11),
    (4,  17, 7,  '2026-11-22 08:00:00+03', 16),
    (5,  22, 9,  '2026-11-22 08:00:00+03', 21),
    (6,  27, 11, '2026-11-22 08:00:00+03', 26),
    (7,  32, 13, '2026-11-22 08:00:00+03', 31),
    (8,  37, 15, '2026-11-22 08:00:00+03', 36),
    (9,  42, 17, '2026-11-22 08:00:00+03', 41),
    (10, 47, 19, '2026-11-22 08:00:00+03', 46),
    (11, 52, 21, '2026-11-22 08:00:00+03', 51),
    (12, 57, 23, '2026-11-22 08:00:00+03', 56),
    (13, 62, 25, '2026-11-22 08:00:00+03', 61),
    (14, 67, 27, '2026-11-22 08:00:00+03', 66),
    (15, 72, 29, '2026-11-22 08:00:00+03', 71),
    (16, 77, 31, '2026-11-22 08:00:00+03', 76),
    (17, 82, 33, '2026-11-22 08:00:00+03', 81),
    (18, 87, 35, '2026-11-22 08:00:00+03', 86),
    (19, 92, 37, '2026-11-22 08:00:00+03', 91),
    (20, 97, 39, '2026-11-22 08:00:00+03', 96),
    (21, 102, 41,'2026-11-22 08:00:00+03', 101),
    (22, 107, 43,'2026-11-22 08:00:00+03', 106);

-- Parcels: 3 parcels per SACCO (60 parcels), varied statuses.
-- id 6-105 continue from demo fixture (which ended at id 5).
INSERT INTO parcels (id, sacco_id, code, route_id, sender_name, sender_phone, recipient_name, recipient_phone, created_at) OVERRIDING SYSTEM VALUE
VALUES
    (6,  3,  'RVR-20261120-001', 1,  'Amina Wanjiru', '+254720000011', 'John Kimani',  '+254720000101', '2026-11-20 09:00:00+03'),
    (7,  3,  'RVR-20261120-002', 1,  'Joseph Ochieng', '+254720000012', 'Mary Atieno',  '+254720000102', '2026-11-20 10:00:00+03'),
    (8,  3,  'RVR-20261121-003', 1,  'Grace Wambui',   '+254720000015', 'Peter Otieno', '+254720000103', '2026-11-21 11:00:00+03'),
    (9,  4,  'CST-20261120-001', 2,  'Samuel Kiptoo',  '+254720000016', 'Anne Wanjiku', '+254720000104', '2026-11-20 09:30:00+03'),
    (10, 4,  'CST-20261121-002', 2,  'Peter Omondi',   '+254720000014', 'David Ochola', '+254720000105', '2026-11-21 10:30:00+03'),
    (11, 4,  'CST-20261122-003', 2,  'Grace Wambui',   '+254720000015', 'Faith Njeri',  '+254720000106', '2026-11-22 11:30:00+03'),
    (12, 5,  'WST-20261120-001', 3,  'Esther Akinyi',  '+254720000021', 'Kevin Mutua',  '+254720000107', '2026-11-20 10:30:00+03'),
    (13, 5,  'WST-20261121-002', 3,  'Jane Wanjiku',   '+254720000023', 'Anthony K',    '+254720000108', '2026-11-21 11:30:00+03'),
    (14, 5,  'WST-20261122-003', 3,  'Mercy Cherono',  '+254720000025', 'Victor O',     '+254720000109', '2026-11-22 12:30:00+03'),
    (15, 6,  'NZA-20261120-001', 4,  'Dorothy Njeri',  '+254720000027', 'George Kimani','+254720000110', '2026-11-20 11:30:00+03'),
    (16, 6,  'NZA-20261121-002', 4,  'Susan Wambui',   '+254720000029', 'Francis K',    '+254720000111', '2026-11-21 12:30:00+03'),
    (17, 6,  'NZA-20261122-003', 4,  'Rose Akinyi',    '+254720000031', 'Samuel M',     '+254720000112', '2026-11-22 13:30:00+03'),
    (18, 7,  'CNR-20261120-001', 5,  'Hellen Chepnget','+254720000033', 'Daniel O',     '+254720000113', '2026-11-20 12:30:00+03'),
    (19, 7,  'CNR-20261121-002', 5,  'Grace Wanjiku',  '+254720000035', 'James K',      '+254720000114', '2026-11-21 13:30:00+03'),
    (20, 7,  'CNR-20261122-003', 5,  'Nancy Wanjiru',  '+254720000037', 'Michael O',    '+254720000115', '2026-11-22 14:30:00+03'),
    (21, 8,  'EST-20261120-001', 6,  'Ruth Njeri',     '+254720000039', 'Paul Mwangi',  '+254720000116', '2026-11-20 13:30:00+03'),
    (22, 8,  'EST-20261121-002', 6,  'Esther Chebet',  '+254720000041', 'Brian A',      '+254720000117', '2026-11-21 14:30:00+03'),
    (23, 8,  'EST-20261122-003', 6,  'Mary Mutua',     '+254720000043', 'Joseph K',     '+254720000118', '2026-11-22 15:30:00+03'),
    (24, 9,  'NRC-20261120-001', 7,  'Dorothy Wambui', '+254720000045', 'Victor K',     '+254720000119', '2026-11-20 14:30:00+03'),
    (25, 9,  'NRC-20261121-002', 7,  'Rose Omondi',    '+254720000047', 'Samuel W',     '+254720000120', '2026-11-21 15:30:00+03'),
    (26, 9,  'NRC-20261122-003', 7,  'Hellen Karanja', '+254720000049', 'Daniel C',     '+254720000121', '2026-11-22 16:30:00+03'),
    (27, 10, 'SCP-20261120-001', 8,  'Grace Ochola',   '+254720000051', 'James W',      '+254720000122', '2026-11-20 15:30:00+03'),
    (28, 10, 'SCP-20261121-002', 8,  'Nancy Kiptoo',   '+254720000053', 'Michael N',    '+254720000123', '2026-11-21 16:30:00+03'),
    (29, 10, 'SCP-20261122-003', 8,  'Ruth Ochieng',   '+254720000055', 'Paul M',       '+254720000124', '2026-11-22 17:30:00+03'),
    (30, 11, 'HLD-20261120-001', 9,  'Esther Karanja', '+254720000057', 'Brian W',      '+254720000125', '2026-11-20 16:30:00+03'),
    (31, 11, 'HLD-20261121-002', 9,  'Mary Chebet',    '+254720000059', 'Joseph A',     '+254720000126', '2026-11-21 17:30:00+03'),
    (32, 11, 'HLD-20261122-003', 9,  'Dorothy Mutua',  '+254720000061', 'Victor K',     '+254720000127', '2026-11-22 18:30:00+03'),
    (33, 12, 'LBL-20261120-001', 10, 'Rose Mwangi',    '+254720000063', 'Samuel O',     '+254720000128', '2026-11-20 17:30:00+03'),
    (34, 12, 'LBL-20261121-002', 10, 'Hellen Ochieng', '+254720000065', 'Daniel W',     '+254720000129', '2026-11-21 18:30:00+03'),
    (35, 12, 'LBL-20261122-003', 10, 'Grace Kipyegon', '+254720000067', 'James C',      '+254720000130', '2026-11-22 19:30:00+03'),
    (36, 13, 'RFT-20261120-001', 11, 'Nancy Muthami',  '+254720000069', 'Michael C',    '+254720000131', '2026-11-20 18:30:00+03'),
    (37, 13, 'RFT-20261121-002', 11, 'Ruth Ochola',    '+254720000071', 'Paul K',       '+254720000132', '2026-11-21 19:30:00+03'),
    (38, 13, 'RFT-20261122-003', 11, 'Esther Njeri',   '+254720000073', 'Brian W',      '+254720000133', '2026-11-22 20:30:00+03'),
    (39, 14, 'MKE-20261120-001', 12, 'Mary Kipyegon',  '+254720000075', 'Joseph O',     '+254720000134', '2026-11-20 19:30:00+03'),
    (40, 14, 'MKE-20261121-002', 12, 'Dorothy Mutua',  '+254720000077', 'Victor N',     '+254720000135', '2026-11-21 20:30:00+03'),
    (41, 14, 'MKE-20261122-003', 12, 'Rose Karanja',   '+254720000079', 'Samuel W',     '+254720000136', '2026-11-22 21:30:00+03'),
    (42, 15, 'GRC-20261120-001', 13, 'Hellen Akinyi',  '+254720000081', 'Daniel M',     '+254720000137', '2026-11-20 20:30:00+03'),
    (43, 15, 'GRC-20261121-002', 13, 'Grace Omondi',   '+254720000083', 'James K',      '+254720000138', '2026-11-21 21:30:00+03'),
    (44, 15, 'GRC-20261122-003', 13, 'Nancy Cherono',  '+254720000085', 'Michael M',    '+254720000139', '2026-11-22 22:30:00+03'),
    (45, 16, 'VLT-20261120-001', 14, 'Ruth Karanja',   '+254720000087', 'Paul O',       '+254720000140', '2026-11-20 21:30:00+03'),
    (46, 16, 'VLT-20261121-002', 14, 'Esther Mwangi',  '+254720000089', 'Brian C',      '+254720000141', '2026-11-21 22:30:00+03'),
    (47, 16, 'VLT-20261122-003', 14, 'Mary Ochola',    '+254720000091', 'Joseph K',     '+254720000142', '2026-11-22 23:30:00+03'),
    (48, 17, 'MBG-20261120-001', 17, 'Samuel Kiptoo',  '+254720000016', 'Nancy A',      '+254720000143', '2026-11-20 22:30:00+03'),
    (49, 17, 'MBG-20261121-002', 17, 'Michael Karanja','+254720000102', 'Ruth W',       '+254720000144', '2026-11-21 23:30:00+03'),
    (50, 17, 'MBG-20261122-003', 17, 'Paul Njeri',     '+254720000104', 'Esther O',     '+254720000145', '2026-11-22 00:30:00+03'),
    (51, 18, 'ELS-20261120-001', 18, 'Brian Mutua',    '+254720000106', 'Mary K',       '+254720000146', '2026-11-20 23:30:00+03'),
    (52, 18, 'ELS-20261121-002', 18, 'Joseph Muthami', '+254720000108', 'Dorothy M',    '+254720000147', '2026-11-21 00:30:00+03'),
    (53, 18, 'ELS-20261122-003', 18, 'Victor Ochola',  '+254720000110', 'Grace O',      '+254720000148', '2026-11-22 01:30:00+03'),
    (54, 19, 'KHL-20261120-001', 19, 'Grace Wanjiru',  '+254720000015', 'James M',      '+254720000149', '2026-11-21 01:30:00+03'),
    (55, 19, 'KHL-20261121-002', 19, 'Daniel Omondi',  '+254720000034', 'Nancy A',      '+254720000150', '2026-11-21 02:30:00+03'),
    (56, 19, 'KHL-20261122-003', 19, 'Rose Akinyi',    '+254720000031', 'Michael K',    '+254720000151', '2026-11-22 03:30:00+03'),
    (57, 20, 'NYR-20261120-001', 20, 'Grace Wanjiku',  '+254720000035', 'Ruth K',       '+254720000152', '2026-11-21 04:30:00+03'),
    (58, 20, 'NYR-20261121-002', 20, 'James Kiptoo',   '+254720000036', 'Paul K',       '+254720000153', '2026-11-21 05:30:00+03'),
    (59, 20, 'NYR-20261122-003', 20, 'Nancy Wanjiru',  '+254720000037', 'Esther K',     '+254720000154', '2026-11-22 06:30:00+03'),
    (60, 21, 'EMB-20261120-001', 21, 'Grace Ochola',   '+254720000051', 'Brian K',      '+254720000155', '2026-11-21 07:30:00+03'),
    (61, 21, 'EMB-20261121-002', 21, 'Nancy Kiptoo',   '+254720000053', 'Joseph K',     '+254720000156', '2026-11-21 08:30:00+03'),
    (62, 21, 'EMB-20261122-003', 21, 'Ruth Ochieng',   '+254720000055', 'Victor K',     '+254720000157', '2026-11-22 09:30:00+03'),
    (63, 22, 'NKX-20261120-001', 22, 'Esther Karanja', '+254720000057', 'Mary K',       '+254720000158', '2026-11-21 10:30:00+03'),
    (64, 22, 'NKX-20261121-002', 22, 'Brian Wambui',   '+254720000074', 'Daniel K',     '+254720000159', '2026-11-21 11:30:00+03'),
    (65, 22, 'NKX-20261122-003', 22, 'Mary Kipyegon',  '+254720000075', 'James K',      '+254720000160', '2026-11-22 12:30:00+03');

-- Custody events: full chains for 2 parcels per SACCO (40 parcels), partial
-- for the third (at counter). Event ids continue after demo fixture (which ended at 27).
-- Pattern per parcel: registered, price_confirmed, payment_confirmed, id_issued,
-- dispatched, in_transit, arrived, released (8 events each).
INSERT INTO custody_events (id, event_uuid, sacco_id, parcel_id, event_type, actor_id, captured_at, received_at, payload) OVERRIDING SYSTEM VALUE
VALUES
    -- SACCO 3, parcel 6: delivered
    (28,  'c0000001-0001-4001-8001-000000000001', 3, 6,  'registered',      11, '2026-11-20 09:00:00+03', '2026-11-20 09:00:00+03', '{"source":"seed"}'),
    (29,  'c0000002-0002-4002-8002-000000000002', 3, 6,  'price_confirmed', 11, '2026-11-20 09:05:00+03', '2026-11-20 09:05:00+03', '{"fee":350}'),
    (30,  'c0000003-0003-4003-8003-000000000003', 3, 6,  'payment_confirmed',12, '2026-11-20 09:10:00+03', '2026-11-20 09:10:00+03', '{"fee":350}'),
    (31,  'c0000004-0004-4004-8004-000000000004', 3, 6,  'id_issued',       12, '2026-11-20 09:15:00+03', '2026-11-20 09:15:00+03', '{"code":"RVR-20261120-001"}'),
    (32,  'c0000005-0005-4005-8005-000000000005', 3, 6,  'dispatched',      12, '2026-11-20 10:00:00+03', '2026-11-20 10:00:00+03', '{"vehicle":"KDA 100A"}'),
    (33,  'c0000006-0006-4006-8006-000000000006', 3, 6,  'in_transit',      13, '2026-11-20 14:00:00+03', '2026-11-20 14:00:00+03', '{"location":"Molo"}'),
    (34,  'c0000007-0007-4007-8007-000000000007', 3, 6,  'arrived',         13, '2026-11-20 18:00:00+03', '2026-11-20 18:00:00+03', '{"depot":"Eldoret Depot"}'),
    (35,  'c0000008-0008-4008-8008-000000000008', 3, 6,  'released',        12, '2026-11-20 19:00:00+03', '2026-11-20 19:00:00+03', '{"code":"rc-001"}'),
    -- SACCO 3, parcel 7: in transit
    (36,  'c0000009-0009-4009-8009-000000000009', 3, 7,  'registered',      11, '2026-11-20 10:00:00+03', '2026-11-20 10:00:00+03', '{"source":"seed"}'),
    (37,  'c000000a-000a-400a-800a-00000000000a', 3, 7,  'price_confirmed', 11, '2026-11-20 10:05:00+03', '2026-11-20 10:05:00+03', '{"fee":350}'),
    (38,  'c000000b-000b-400b-800b-00000000000b', 3, 7,  'payment_confirmed',12, '2026-11-20 10:10:00+03', '2026-11-20 10:10:00+03', '{"fee":350}'),
    (39,  'c000000c-000c-400c-800c-00000000000c', 3, 7,  'id_issued',       12, '2026-11-20 10:15:00+03', '2026-11-20 10:15:00+03', '{"code":"RVR-20261120-002"}'),
    (40,  'c000000d-000d-400d-800d-00000000000d', 3, 7,  'dispatched',      12, '2026-11-20 11:00:00+03', '2026-11-20 11:00:00+03', '{"vehicle":"KDA 100B"}'),
    (41,  'c000000e-000e-400e-800e-00000000000e', 3, 7,  'in_transit',      13, '2026-11-20 15:00:00+03', '2026-11-20 15:00:00+03', '{"location":"Molo"}'),
    -- SACCO 4, parcel 9: delivered
    (42,  'c000000f-000f-400f-800f-00000000000f', 4, 9,  'registered',      16, '2026-11-20 09:30:00+03', '2026-11-20 09:30:00+03', '{"source":"seed"}'),
    (43,  'c0000010-0010-4010-8010-000000000010', 4, 9,  'price_confirmed', 16, '2026-11-20 09:35:00+03', '2026-11-20 09:35:00+03', '{"fee":400}'),
    (44,  'c0000011-0011-4011-8011-000000000011', 4, 9,  'payment_confirmed',17, '2026-11-20 09:40:00+03', '2026-11-20 09:40:00+03', '{"fee":400}'),
    (45,  'c0000012-0012-4012-8012-000000000012', 4, 9,  'id_issued',       17, '2026-11-20 09:45:00+03', '2026-11-20 09:45:00+03', '{"code":"CST-20261120-001"}'),
    (46,  'c0000013-0013-4013-8013-000000000013', 4, 9,  'dispatched',      18, '2026-11-20 10:30:00+03', '2026-11-20 10:30:00+03', '{"vehicle":"KDB 200A"}'),
    (47,  'c0000014-0014-4014-8014-000000000014', 4, 9,  'in_transit',      18, '2026-11-20 14:30:00+03', '2026-11-20 14:30:00+03', '{"location":"Kilifi"}'),
    (48,  'c0000015-0015-4015-8015-000000000015', 4, 9,  'arrived',         18, '2026-11-20 18:30:00+03', '2026-11-20 18:30:00+03', '{"depot":"Malindi Depot"}'),
    (49,  'c0000016-0016-4016-8016-000000000016', 4, 9,  'released',        17, '2026-11-20 19:30:00+03', '2026-11-20 19:30:00+03', '{"code":"rc-002"}'),
    -- SACCO 4, parcel 10: at counter (registered + priced only)
    (50,  'c0000017-0017-4017-8017-000000000017', 4, 10, 'registered',      16, '2026-11-21 10:30:00+03', '2026-11-21 10:30:00+03', '{"source":"seed"}'),
    (51,  'c0000018-0018-4018-8018-000000000018', 4, 10, 'price_confirmed', 16, '2026-11-21 10:35:00+03', '2026-11-21 10:35:00+03', '{"fee":400}');

-- ============================================================
-- End of SACCO registry seed data
-- ============================================================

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
