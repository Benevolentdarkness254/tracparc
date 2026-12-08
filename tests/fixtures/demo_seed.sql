-- ============================================================
-- TracPrac — demo fixture (tests/fixtures/demo_seed.sql)
-- ============================================================
-- Applied to a FRESH tracparc_demo database AFTER all migrations
-- (make db-demo-reset). It reproduces the state the product demo is
-- built around:
--
--   * one SACCO ("Umoja Shuttle") with the pilot registry mirrored in
--     as reference data (depots, routes, vehicles, rates, crew),
--   * five people with a role each, plus the eight registry crew,
--   * four parcels at four different points of their journey — one
--     delivered, one waiting at the destination depot, one on the
--     road, one still being priced — so every screen of the app has
--     something real to show,
--   * the custody event log behind those parcels. Parcel status is
--     DERIVED from this log; nothing here sets a status field,
--   * complaints, loyalty, issue reports and import reports, so the
--     operations screens are not empty either.
--
-- Run it with the OWNER role (psql): the app role is RLS-scoped and
-- cannot see a tenant before app.sacco_id is set.
--
-- Timestamps are FIXED on purpose. The fixture must produce the same
-- database on every machine, and the parcel codes (UMO-20261125-0001
-- …) encode the day the parcel was created.
--
-- NEVER load this file into a real database: the demo accounts it
-- creates get a known password from tests/fixtures/demo_password.sql.

BEGIN;

-- Tenant ----------------------------------------------------------------
INSERT INTO saccos (id, name, slug, tagline, contact_phone, created_at) OVERRIDING SYSTEM VALUE
VALUES (1, 'Umoja Shuttle', 'umoja-shuttle',
        'Nairobi to Kisumu, parcel by parcel.', '+254700000001',
        '2026-11-29 22:49:20+03');

-- People ----------------------------------------------------------------
-- A person is a GLOBAL identity (D17): the users row carries no SACCO and
-- no role. The belonging lives in sacco_memberships, and TracPrac's own
-- staff — the tech admin, who serves EVERY SACCO — live in platform_staff.
--
-- users.imported_by points back at users, so the importer (Moses, the
-- tech admin) has to exist before the rows that credit him.
INSERT INTO users (id, phone, name, created_at, source, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (5, '+254700000006', 'Moses Njoroge',    '2026-11-29 22:49:20+03', 'manual', '2026-11-29 22:49:20+03', NULL), -- TracPrac tech admin
    (3, '+254700000004', 'Grace Wanjiru',     '2026-11-29 22:49:20+03', 'manual', '2026-11-29 22:49:20+03', NULL), -- customer
    (1, '+254700000001', 'Amina Otieno',      '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5), -- parcel_ops_manager
    (2, '+254700000002', 'Joseph Kimani',    '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5), -- vehicle_crew
    (4, '+254700000005', 'Faith Achieng',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5), -- depot_handler
    (6, '+254710000004', 'Peter Omondi',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (7, '+254710000005', 'Mary Wambui',      '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (8, '+254710000006', 'Samuel Kiptoo',    '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (9, '+254710000007', 'Anne Njeri',       '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (10, '+254710000008', 'David Mwangi',    '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5);

-- Belonging ----------------------------------------------------------------
-- The SACCO each person belongs to, and the role they hold there. The
-- registry external id belongs to the BELONGING (it is that SACCO's id for
-- the person), so it moved here with it.
--
-- source='import': the reference-data pipeline is how these people arrived.
-- The finer provenance (api / file / manual) stays on the global user row.
INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, external_id, imported_at, imported_by)
SELECT m.user_id, 1, r.id, 'import', m.external_id, '2026-11-30 14:51:41+03', 5
FROM (VALUES
    (1::bigint,  'parcel_ops_manager', 'CRE-002'::text),
    (2::bigint,  'vehicle_crew',       'CRE-001'::text),
    (3::bigint,  'customer',           NULL::text),
    (4::bigint,  'depot_handler',      'CRE-003'::text),
    (6::bigint,  'vehicle_crew',       'CRE-004'::text),
    (7::bigint,  'vehicle_crew',       'CRE-005'::text),
    (8::bigint,  'vehicle_crew',       'CRE-006'::text),
    (9::bigint,  'vehicle_crew',       'CRE-007'::text),
    (10::bigint, 'vehicle_crew',       'CRE-008'::text)
) AS m(user_id, role_name, external_id)
JOIN roles r ON r.name = m.role_name;

-- TracPrac's own staff: there is no SACCO to point at, because a tech
-- admin serves every SACCO.
INSERT INTO platform_staff (user_id, role_id)
SELECT 5, r.id FROM roles r WHERE r.name = 'tech_admin';

-- Reference data --------------------------------------------------------
-- The pilot registry (demo/pilot-registry/csv) mirrored in, the way the
-- import endpoint mirrors it: source='file', external_id from the CSV.
INSERT INTO depots (id, sacco_id, name, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (9,  1, 'Nairobi', 'file', 'DEP-001', '2026-11-30 14:44:22+03', 5),
    (10, 1, 'Nakuru',  'file', 'DEP-002', '2026-11-30 14:44:22+03', 5),
    (11, 1, 'Kericho', 'file', 'DEP-003', '2026-11-30 14:44:22+03', 5),
    (12, 1, 'Kisumu',  'file', 'DEP-004', '2026-11-30 14:44:22+03', 5);

INSERT INTO routes (id, sacco_id, origin, destination, stages, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 'Nairobi', 'Kisumu', '["Nakuru", "Kericho"]', 'file', 'RTE-001', '2026-11-30 14:44:32+03', 5),
    (2, 1, 'Nairobi', 'Eldoret', '["Nakuru", "Kakamega"]', 'file', 'RTE-002', '2026-11-30 14:44:32+03', 5),
    (3, 1, 'Kisumu',  'Nairobi', '["Kericho", "Nakuru"]', 'file', 'RTE-003', '2026-11-30 14:44:32+03', 5),
    (4, 1, 'Nairobi', 'Mombasa', '["Voi", "Mariakani"]',  'file', 'RTE-004', '2026-11-30 14:44:32+03', 5);

INSERT INTO vehicles (id, sacco_id, plate, capacity_kg, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 'KDA 123A', 900,  'file', 'VEH-001', '2026-11-30 14:51:41+03', 5),
    (2, 1, 'KDA 124B', 800,  'file', 'VEH-002', '2026-11-30 14:51:41+03', 5),
    (3, 1, 'KDA 125C', 1000, 'file', 'VEH-003', '2026-11-30 14:51:41+03', 5),
    (4, 1, 'KDA 126D', 1200, 'file', 'VEH-004', '2026-11-30 14:51:41+03', 5),
    (5, 1, 'KDA 127E', 900,  'file', 'VEH-005', '2026-11-30 14:51:41+03', 5),
    (6, 1, 'KDA 128F', 750,  'file', 'VEH-006', '2026-11-30 14:51:41+03', 5);

INSERT INTO price_rates (id, sacco_id, destination, size_class, fee, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (1,  1, 'Kisumu',  'small',  450,  'file', 'RATE-004', '2026-11-30 14:44:22+03', 5),
    (2,  1, 'Kisumu',  'medium', 700,  'file', 'RATE-005', '2026-11-30 14:44:22+03', 5),
    (3,  1, 'Kisumu',  'large',  1000, 'file', 'RATE-006', '2026-11-30 14:44:22+03', 5),
    (4,  1, 'Nakuru',  'small',  250,  'file', 'RATE-001', '2026-11-30 14:44:22+03', 5),
    (5,  1, 'Nakuru',  'medium', 400,  'file', 'RATE-002', '2026-11-30 14:44:22+03', 5),
    (6,  1, 'Nakuru',  'large',  600,  'file', 'RATE-003', '2026-11-30 14:44:22+03', 5),
    (7,  1, 'Eldoret', 'small',  350,  'file', 'RATE-007', '2026-11-30 14:44:22+03', 5),
    (8,  1, 'Eldoret', 'medium', 550,  'file', 'RATE-008', '2026-11-30 14:44:22+03', 5),
    (9,  1, 'Eldoret', 'large',  850,  'file', 'RATE-009', '2026-11-30 14:44:22+03', 5),
    (10, 1, 'Mombasa', 'small',  600,  'file', 'RATE-010', '2026-11-30 14:44:22+03', 5),
    (11, 1, 'Mombasa', 'medium', 950,  'file', 'RATE-011', '2026-11-30 14:44:22+03', 5),
    (12, 1, 'Mombasa', 'large',  1400, 'file', 'RATE-012', '2026-11-30 14:44:22+03', 5);

INSERT INTO crew_members (id, sacco_id, user_id, name, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 6,  'Peter Omondi',  'file', 'CRE-004', '2026-11-30 14:51:41+03', 5),
    (2, 1, 7,  'Mary Wambui',   'file', 'CRE-005', '2026-11-30 14:51:41+03', 5),
    (3, 1, 8,  'Samuel Kiptoo', 'file', 'CRE-006', '2026-11-30 14:51:41+03', 5),
    (4, 1, 9,  'Anne Njeri',    'file', 'CRE-007', '2026-11-30 14:51:41+03', 5),
    (5, 1, 10, 'David Mwangi',  'file', 'CRE-008', '2026-11-30 14:51:41+03', 5),
    (6, 1, 2,  'Joseph Kimani', 'file', 'CRE-001', '2026-11-30 14:51:41+03', 5),
    (7, 1, 1,  'Amina Otieno',  'file', 'CRE-002', '2026-11-30 14:51:41+03', 5),
    (8, 1, 4,  'Faith Achieng',  'file', 'CRE-003', '2026-11-30 14:51:41+03', 5);

-- One crew member is on the road: Joseph (user 2) drives KDA 123A.
INSERT INTO crew_assignments (id, sacco_id, user_id, vehicle_id, assigned_at, assigned_by) OVERRIDING SYSTEM VALUE
VALUES (1, 1, 2, 1, '2026-11-30 13:31:37+03', 4);

-- Parcels ----------------------------------------------------------------
-- The code encodes the registration day. No status column: the status of
-- every one of these is derived from its custody events below.
INSERT INTO parcels (id, sacco_id, code, route_id, sender_name, sender_phone, recipient_name, recipient_phone, created_at) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 'UMO-20261125-0001', 1, 'Grace Wanjiru', '+254700000004', 'John Mwangi',  '+254711100001', '2026-11-29 22:49:20+03'),
    (2, 1, 'UMO-20261127-0002', 1, 'Grace Wanjiru', '+254700000004', 'Susan Atieno', '+254711100002', '2026-11-29 22:49:20+03'),
    (3, 1, 'UMO-20261129-0003', 1, 'Brian Ouma',   '+254722300003', 'Faith Achieng', '+254700000005', '2026-11-29 22:49:20+03'),
    (4, 1, 'UMO-20261129-0004', 1, 'Brian Ouma',   '+254722300003', 'Ali Hassan',   '+254711100004', '2026-11-29 22:49:20+03'),
    -- Parcel 5 is Grace's active consignment, so the CUSTOMER account also
    -- has a parcel whose map has a live vehicle fix (parcel 3 belongs to
    -- staff). It is on the road with vehicle 1.
    (5, 1, 'UMO-20261203-0005', 1, 'Grace Wanjiru', '+254700000004', 'Daniel Kiprop', '+254711100005', '2026-12-03 08:00:00+03');

-- Custody events ---------------------------------------------------------
-- THE event log: append-only, and the only place a parcel's status comes
-- from. Each event carries a client-generated UUID so a retry can never
-- duplicate a row.
--
-- Parcel 1: full journey Nairobi -> Nakuru -> Kericho -> Kisumu, released.
-- Parcel 2: same route, arrived at Kisumu but not yet released (the
--           recipient has not collected it).
-- Parcel 3: dispatched from Nairobi, on the road.
-- Parcel 4: registered and priced only — still at the counter.
INSERT INTO custody_events (id, event_uuid, sacco_id, parcel_id, event_type, actor_id, captured_at, received_at, payload) OVERRIDING SYSTEM VALUE
VALUES
    -- Parcel 1 — delivered and released
    (1,  '11111111-1111-4111-8111-111111111111', 1, 1, 'registered',       3, '2026-11-25 22:49:20+03', '2026-11-29 22:49:20+03', '{"source": "demo"}'),
    (2,  '22222222-2222-4222-8222-222222222222', 1, 1, 'price_confirmed',  3, '2026-11-25 22:49:20+03', '2026-11-29 22:49:20+03', '{"fee": 650}'),
    (3,  '33333333-3333-4333-8333-333333333333', 1, 1, 'payment_confirmed',4, '2026-11-25 22:49:20+03', '2026-11-29 22:49:20+03', '{"fee": 650}'),
    (4,  '44444444-4444-4444-8444-444444444444', 1, 1, 'id_issued',        4, '2026-11-25 22:49:20+03', '2026-11-29 22:49:20+03', '{"code": "UMO-20261125-0001"}'),
    (5,  '55555555-5555-4555-8555-555555555555', 1, 1, 'dispatched',       2, '2026-11-26 22:49:20+03', '2026-11-29 22:49:20+03', '{"vehicle": "KDA 123A"}'),
    (6,  '66666666-6666-4666-8666-666666666666', 1, 1, 'in_transit',       2, '2026-11-26 22:49:20+03', '2026-11-29 22:49:20+03', '{"location": "Nakuru"}'),
    (7,  '77777777-7777-4777-8777-777777777777', 1, 1, 'arrived',          4, '2026-11-28 22:49:20+03', '2026-11-29 22:49:20+03', '{"depot": "Kisumu"}'),
    (8,  '88888888-8888-4888-8888-888888888888', 1, 1, 'released',         4, '2026-11-29 02:49:20+03', '2026-11-29 22:49:20+03', '{"code": "release-code-valid"}'),
    -- Parcel 2 — arrived, waiting for collection
    (9,  '99999999-9999-4999-8999-999999999999', 1, 2, 'registered',       3, '2026-11-27 22:49:20+03', '2026-11-29 22:49:20+03', '{"source": "demo"}'),
    (10, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 1, 2, 'price_confirmed',  3, '2026-11-27 22:49:20+03', '2026-11-29 22:49:20+03', '{"fee": 450}'),
    (11, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 1, 2, 'payment_confirmed',4, '2026-11-27 22:49:20+03', '2026-11-29 22:49:20+03', '{"fee": 450}'),
    (12, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 1, 2, 'id_issued',        4, '2026-11-27 22:49:20+03', '2026-11-29 22:49:20+03', '{"code": "UMO-20261127-0002"}'),
    (13, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 1, 2, 'dispatched',       2, '2026-11-28 10:49:20+03', '2026-11-29 22:49:20+03', '{"vehicle": "KDA 123A"}'),
    (14, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 1, 2, 'in_transit',       2, '2026-11-28 16:49:20+03', '2026-11-29 22:49:20+03', '{"location": "Kericho"}'),
    (15, 'ffffffff-ffff-4fff-8fff-ffffffffffff', 1, 2, 'arrived',          4, '2026-11-29 20:49:20+03', '2026-11-29 22:49:20+03', '{"depot": "Kisumu"}'),
    -- Parcel 3 — on the road
    (16, '00000001-0000-4000-8000-000000000001', 1, 3, 'registered',       3, '2026-11-29 16:49:20+03', '2026-11-29 22:49:20+03', '{"source": "demo"}'),
    (17, '00000002-0000-4000-8000-000000000002', 1, 3, 'price_confirmed',  3, '2026-11-29 16:49:20+03', '2026-11-29 22:49:20+03', '{"fee": 950}'),
    (18, '00000003-0000-4000-8000-000000000003', 1, 3, 'payment_confirmed',1, '2026-11-29 17:49:20+03', '2026-11-29 22:49:20+03', '{"fee": 950}'),
    (19, '00000004-0000-4000-8000-000000000004', 1, 3, 'id_issued',        1, '2026-11-29 17:49:20+03', '2026-11-29 22:49:20+03', '{"code": "UMO-20261129-0003"}'),
    -- Parcel 4 — registered and priced, still at the counter
    (20, '00000005-0000-4000-8000-000000000005', 1, 4, 'registered',       3, '2026-11-29 21:49:20+03', '2026-11-29 22:49:20+03', '{"source": "demo"}'),
    (21, '00000006-0000-4000-8000-000000000006', 1, 4, 'price_confirmed',  3, '2026-11-29 21:49:20+03', '2026-11-29 22:49:20+03', '{"fee": 450}'),
    -- Parcel 3 left Nairobi on the assigned vehicle (the newest event:
    -- the one the tracking screen reads).
    (22, '35a18a66-3ff5-4bf6-a440-9e20404a9ec0', 1, 3, 'dispatched',       4, '2026-11-30 13:31:45+03', '2026-11-30 13:31:45+03', '{"depot": "Nairobi", "vehicle_id": 1}'),
    -- Parcel 5 — the customer's active parcel, dispatched on vehicle 1.
    (23, '00000007-0000-4000-8000-000000000007', 1, 5, 'registered',       3, '2026-12-03 08:00:00+03', '2026-12-03 08:00:00+03', '{"source": "demo"}'),
    (24, '00000008-0000-4000-8000-000000000008', 1, 5, 'price_confirmed',  1, '2026-12-03 08:05:00+03', '2026-12-03 08:05:00+03', '{"fee": 650}'),
    (25, '00000009-0000-4000-8000-000000000009', 1, 5, 'payment_confirmed',1, '2026-12-03 08:06:00+03', '2026-12-03 08:06:00+03', '{"fee": 650}'),
    (26, '0000000a-0000-4000-8000-00000000000a', 1, 5, 'id_issued',        1, '2026-12-03 08:07:00+03', '2026-12-03 08:07:00+03', '{"code": "UMO-20261203-0005"}'),
    (27, '0000000b-0000-4000-8000-00000000000b', 1, 5, 'dispatched',       2, '2026-12-03 08:10:00+03', '2026-12-03 08:10:00+03', '{"depot": "Nairobi", "vehicle_id": 1}');

-- Operations -------------------------------------------------------------
-- A closed complaint on the delivered parcel and an open one on the parcel
-- still in transit: the support screen has something to show either way.
INSERT INTO complaints (id, sacco_id, parcel_id, raised_by, assigned_to, status, resolution, issue_type, created_at, updated_at, closed_at) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 1, 3, 1, 'closed',
        'Parcel delivered and released; recipient disputed late drop — verified from custody log.',
        'other', '2026-11-29 04:49:20+03', '2026-11-29 22:49:20+03', '2026-11-29 22:49:20+03'),
    (2, 1, 3, 3, NULL, 'open', NULL,
        'other', '2026-11-29 18:49:20+03', '2026-11-29 22:49:20+03', NULL);

-- Loyalty: one account for the sender, and the tier table behind it.
INSERT INTO loyalty_tiers (id, sacco_id, tier, min_parcels, discount_pct, source, imported_at) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 'standard', 0,  0,   'manual', '2026-11-29 22:49:20+03'),
    (2, 1, 'silver',   10, 5,   'manual', '2026-11-29 22:49:20+03'),
    (3, 1, 'gold',     30, 10,  'manual', '2026-11-29 22:49:20+03');

INSERT INTO loyalty_accounts (id, sacco_id, user_id, points, tier) OVERRIDING SYSTEM VALUE
VALUES (1, 1, 3, 10, 'standard');

-- Issue reports raised from the field — the "other" screen of the app.
INSERT INTO issue_reports (id, sacco_id, user_id, category, subject, details, app_version, device, created_at) OVERRIDING SYSTEM VALUE
VALUES
    (1, 1, 3, 'network', 'Sync never finishes at the depot',
        'Three events stay pending since this morning.',
        '1.0.0', 'android 14', '2026-11-30 13:57:14+03'),
    (2, 1, 3, 'network', 'Sync never finishes at the depot',
        'Three events stay pending since this morning. The depot counter has no network all day.',
        NULL, NULL, '2026-11-30 14:16:27+03'),
    (3, 1, 2, 'bug', 'In-transit form will not save',
        'The vehicle field clears itself when the keyboard opens, so the event cannot be saved on the road.',
        NULL, NULL, '2026-11-30 14:16:29+03'),
    (4, 1, 4, 'data', 'Manifest shows a parcel that was already released',
        'The load vehicle screen still lists UMO-20261125-0001 after it was released yesterday.',
        NULL, NULL, '2026-11-30 14:16:30+03'),
    (5, 1, 1, 'other', 'Rate card shows the old Kisumu fee',
        'The medium parcel fee is 650 in the app but the notice board says 600.',
        NULL, NULL, '2026-11-30 14:16:31+03');

-- Registry import configuration ------------------------------------------
-- Every reference domain is served from the registry files, and the last
-- import is inside the stale window (24h), so the admin screens show
-- "up to date" rather than "stale".
INSERT INTO domain_config (sacco_id, domain, mode, stale_after_secs, last_import_at, last_source, updated_at) OVERRIDING SYSTEM VALUE
VALUES
    (1, 'depots',   'file', 86400, '2026-11-30 14:51:41+03', 'file', '2026-11-30 14:51:41+03'),
    (1, 'routes',   'file', 86400, '2026-11-30 14:51:41+03', 'file', '2026-11-30 14:51:41+03'),
    (1, 'vehicles', 'file', 86400, '2026-11-30 14:51:41+03', 'file', '2026-11-30 14:51:41+03'),
    (1, 'rates',    'file', 86400, '2026-11-30 14:51:41+03', 'file', '2026-11-30 14:51:41+03'),
    (1, 'crew',     'file', 86400, '2026-11-30 14:51:41+03', 'file', '2026-11-30 14:51:41+03'),
    (1, 'staff',    'file', 86400, '2026-11-30 14:51:41+03', 'file', '2026-11-30 14:51:41+03');

-- Import reports ---------------------------------------------------------
-- The audit trail of the registry imports that produced the reference data
-- above: a dry run first, then the applied run, then a second pass that
-- found nothing new, and finally a conflict that needs a human decision.
--
-- The sha256 values are the ones recorded when the demo registry was
-- imported; a fresh import records the hash of the files as they are now.
INSERT INTO import_reports (id, sacco_id, domain, source, file_name, file_sha256, outcome, counts, notes, actor_id, created_at) OVERRIDING SYSTEM VALUE
VALUES
    (1,  1, 'depots',   'file', 'depots.csv',   'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'dry_run', '{"new": 0, "updated": 4, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:09+03'),
    (2,  1, 'routes',   'file', 'routes.csv',   'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'dry_run', '{"new": 3, "updated": 1, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:09+03'),
    (3,  1, 'vehicles', 'file', 'vehicles.csv', 'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'dry_run', '{"new": 5, "updated": 1, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:09+03'),
    (4,  1, 'rates',    'file', 'rates.csv',    'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'dry_run', '{"new": 9, "updated": 3, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:09+03'),
    (5,  1, 'crew',     'file', 'crew.csv',     'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'dry_run', '{"new": 5, "updated": 3, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:09+03'),
    (6,  1, 'staff',    'file', 'staff.csv',    'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'dry_run', '{"new": 5, "updated": 3, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:10+03'),
    (7,  1, 'depots',   'file', 'depots.csv',   'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 0, "updated": 4, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:22+03'),
    (8,  1, 'rates',    'file', 'rates.csv',    'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 9, "updated": 3, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:22+03'),
    (9,  1, 'routes',   'file', 'routes.csv',   'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 3, "updated": 1, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:32+03'),
    (10, 1, 'vehicles', 'file', 'vehicles.csv', 'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 5, "updated": 1, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:44:32+03'),
    (11, 1, 'depots',   'file', 'depots.csv',   'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 0, "updated": 0, "conflict": 0, "unchanged": 4}', NULL, 5, '2026-11-30 14:51:41+03'),
    (12, 1, 'routes',   'file', 'routes.csv',   'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 0, "updated": 0, "conflict": 0, "unchanged": 4}', NULL, 5, '2026-11-30 14:51:41+03'),
    (13, 1, 'vehicles', 'file', 'vehicles.csv', 'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 0, "updated": 6, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:51:41+03'),
    (14, 1, 'rates',    'file', 'rates.csv',    'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 0, "updated": 0, "conflict": 0, "unchanged": 12}', NULL, 5, '2026-11-30 14:51:41+03'),
    (15, 1, 'crew',     'file', 'crew.csv',     'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 5, "updated": 3, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:51:41+03'),
    (16, 1, 'staff',    'file', 'staff.csv',    'bf754fa8e4a3ce056ac60a0f1f97a13debb68221e91a3ad989f3315f9916ca3b', 'applied', '{"new": 0, "updated": 8, "conflict": 0, "unchanged": 0}', NULL, 5, '2026-11-30 14:51:41+03'),
    (17, 1, 'crew',     'file', 'crew.csv',     'acf01b0ed64e1dd5441f4a3b0f94bb1265ba75d72c061ee83319a5a1b287ff57', 'conflict',
        '{"new": 0, "updated": 0, "conflict": 1, "unchanged": 0}',
        '[{"key":"phone:+254700000002","existing":{"external_id":"CRE-001","id":"2","name":"Joseph Kimani","phone":"+254700000002","source":"file"},"incoming":{"depot_name":"","external_id":"CRE-009","name":"Joseph K. (duplicate record)","phone":"+254700000002","role":"vehicle_crew","vehicle_plate":"KDA 124B"},"reason":"same natural key, different external_id — needs human decision"}]',
        5, '2026-11-30 14:52:19+03');

-- A demo GPS fix ----------------------------------------------------------
-- vehicle_positions is empty in a fresh demo, and ParcelMap deliberately
-- renders its "no position" placeholder until the API returns a fix. Give
-- vehicle 1 (KDA 123A) one fix so the tracking page has a map to show; a
-- real crew device supplies these through POST /v1/positions.
INSERT INTO vehicle_positions (sacco_id, vehicle_id, lat, lon, recorded_at)
VALUES (1, 1, -0.303099, 36.080025, now());

-- ------------------------------------------------------------------------
-- Additional SACCOs for onboarding testing (registry fields populated so
-- the /v1/admin/saccos/registry list shows real tenant data for platform
-- staff to manage — retire, reactivate, update registration, etc.).
-- Each SACCO gets 5 users: parcel_ops_manager, depot_handler, vehicle_crew,
-- and 2 customers — mirroring the pilot SACCO's staffing pattern (D17).
-- ------------------------------------------------------------------------

-- More SACCOs --------------------------------------------------------------
INSERT INTO saccos (id, name, slug, tagline, contact_phone,
                    registration_number, county, physical_address, website, email,
                    created_at) OVERRIDING SYSTEM VALUE
VALUES
    (2, 'Mombasa Coastal Express', 'mombasa-coastal-express',
        'Parcels to the coast and back.', '+254711000001',
        'KRB/SACCO/2024/002', 'Mombasa',
        'Moi Avenue, Mombasa', 'https://mombasacoastal.example.co.ke',
        'ops@mombasacoastal.example.co.ke',
        '2026-11-29 22:49:20+03'),
    (3, 'Rift Valley Transporters', 'rift-valley-transporters',
        'Across the Rift, on time.', '+254711000002',
        'KRB/SACCO/2024/003', 'Nakuru',
        'Kenyatta Avenue, Nakuru', 'https://riftvalley.example.co.ke',
        'ops@riftvalley.example.co.ke',
        '2026-11-29 22:49:20+03'),
    (4, 'Western Kenya Haulage', 'western-kenya-haulage',
        'Kisumu to Busia and beyond.', '+254711000003',
        'KRB/SACCO/2024/004', 'Kisumu',
        'Oginga Odinga Road, Kisumu', 'https://westkenya.example.co.ke',
        'ops@westkenya.example.co.ke',
        '2026-11-29 22:49:20+03'),
    (5, 'Central Kenya Couriers', 'central-kenya-couriers',
        'Nairobi to Nanyuki, daily.', '+254711000004',
        'KRB/SACCO/2024/005', 'Nyeri',
        'Kimathi Street, Nyeri', 'https://centralkenya.example.co.ke',
        'ops@centralkenya.example.co.ke',
        '2026-11-29 22:49:20+03'),
    (6, 'North Eastern Logistics', 'north-eastern-logistics',
        'Garissa to Mandera and Wajir.', '+254711000005',
        'KRB/SACCO/2024/006', 'Garissa',
        'Strategic Reserve Road, Garissa', 'https://nel.example.co.ke',
        'ops@nel.example.co.ke',
        '2026-11-29 22:49:20+03'),
    (7, 'Coastal Matatu Sacco', 'coastal-matatu-sacco',
        'Mombasa to Malindi, hourly.', '+254711000006',
        'KRB/SACCO/2024/007', 'Kilifi',
        'Kilifi Road, Kilifi', 'https://coastalmatatu.example.co.ke',
        'ops@coastalmatatu.example.co.ke',
        '2026-11-29 22:49:20+03'),
    (8, 'Eldoret Transit Sacco', 'eldoret-transit-sacco',
        'Kitale to Eldoret and back.', '+254711000007',
        'KRB/SACCO/2024/008', 'Uasin Gishu',
        'Uganda Road, Eldoret', 'https://eldorettransit.example.co.ke',
        'ops@eldorettransit.example.co.ke',
        '2026-11-29 22:49:20+03'),
    (9, 'Nakuru North Sacco', 'nakuru-north-sacco',
        'Nakuru to Molo and Njoro.', '+254711000008',
        'KRB/SACCO/2024/009', 'Nakuru',
        'Nakuru-Nairobi Highway, Nakuru', 'https://nakurunorth.example.co.ke',
        'ops@nakurunorth.example.co.ke',
        '2026-11-29 22:49:20+03');

-- Give the pilot SACCO registry data too -----------------------------------
UPDATE saccos
   SET registration_number = 'KRB/SACCO/2024/001',
       county = 'Nairobi',
       physical_address = 'Muthurwa Market, Nairobi',
       website = 'https://umojashuttle.example.co.ke',
       email = 'ops@umojashuttle.example.co.ke'
 WHERE id = 1;

-- More people (global identities, D17) -------------------------------------
INSERT INTO users (id, phone, name, created_at, source, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    -- SACCO 2 — Mombasa Coastal Express
    (11, '+254720000001', 'Said Juma',          '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (12, '+254720000002', 'Zainab Ali',         '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (13, '+254720000003', 'Omar Hassan',        '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (14, '+254720000004', 'Fatma Said',         '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (15, '+254720000005', 'Kassim Omar',        '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    -- SACCO 3 — Rift Valley Transporters
    (16, '+254721000001', 'Peter Kiprotich',    '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (17, '+254721000002', 'Grace Chepngetich',  '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (18, '+254721000003', 'David Kipkoech',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (19, '+254721000004', 'Esther Chebet',      '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (20, '+254721000005', 'Michael Kimutai',    '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    -- SACCO 4 — Western Kenya Haulage
    (21, '+254722000001', 'Brian Ouma',         '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (22, '+254722000002', 'Mercy Achieng',      '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (23, '+254722000003', 'George Onyango',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (24, '+254722000004', 'Ruth Atieno',        '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (25, '+254722000005', 'Charles Otieno',     '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    -- SACCO 5 — Central Kenya Couriers
    (26, '+254723000001', 'James Mwangi',       '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (27, '+254723000002', 'Rose Wanjiku',       '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (28, '+254723000003', 'John Kamau',         '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (29, '+254723000004', 'Mary Wanjiru',       '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (30, '+254723000005', 'Samuel Njoroge',     '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    -- SACCO 6 — North Eastern Logistics
    (31, '+254724000001', 'Abdirahman Ali',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (32, '+254724000002', 'Fadumo Mohamed',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (33, '+254724000003', 'Ibrahim Hassan',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (34, '+254724000004', 'Khadija Omar',       '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (35, '+254724000005', 'Mohamed Ibrahim',    '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    -- SACCO 7 — Coastal Matatu Sacco
    (36, '+254725000001', 'Juma Mweni',         '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (37, '+254725000002', 'Asha Juma',          '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (38, '+254725000003', 'Hamis Said',         '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (39, '+254725000004', 'Zainab Ali',         '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (40, '+254725000005', 'Omar Juma',          '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    -- SACCO 8 — Eldoret Transit Sacco
    (41, '+254726000001', 'Kipchumba Koech',    '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (42, '+254726000002', 'Chepkorir Mutai',    '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (43, '+254726000003', 'Kiprotich Bett',     '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (44, '+254726000004', 'Florence Chepkirui', '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (45, '+254726000005', 'John Kirui',         '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    -- SACCO 9 — Nakuru North Sacco
    (46, '+254727000001', 'Samuel Maina',       '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (47, '+254727000002', 'Grace Wanjiku',      '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (48, '+254727000003', 'Peter Karanja',      '2026-11-29 22:49:20+03', 'file',   '2026-11-30 14:51:41+03', 5),
    (49, '+254727000004', 'Mercy Wanjiru',      '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL),
    (50, '+254727000005', 'John Njoroge',       '2026-11-29 22:49:20+03', 'manual', '2026-11-30 14:51:41+03', NULL);

-- More memberships (5 per SACCO, ids 2-9) ----------------------------------
INSERT INTO sacco_memberships (user_id, sacco_id, role_id, source, external_id, imported_at, imported_by)
SELECT m.user_id, m.sacco_id, r.id, m.source, m.external_id,
       '2026-11-30 14:51:41+03', 5
FROM (VALUES
    -- SACCO 2
    (11::bigint, 2, 'parcel_ops_manager', 'import', 'CRE-101'::text),
    (12::bigint, 2, 'depot_handler',      'import', 'CRE-102'::text),
    (13::bigint, 2, 'vehicle_crew',       'import', 'CRE-103'::text),
    (14::bigint, 2, 'customer',           'import', NULL::text),
    (15::bigint, 2, 'customer',           'import', NULL::text),
    -- SACCO 3
    (16::bigint, 3, 'parcel_ops_manager', 'import', 'CRE-201'::text),
    (17::bigint, 3, 'depot_handler',      'import', 'CRE-202'::text),
    (18::bigint, 3, 'vehicle_crew',       'import', 'CRE-203'::text),
    (19::bigint, 3, 'customer',           'import', NULL::text),
    (20::bigint, 3, 'customer',           'import', NULL::text),
    -- SACCO 4
    (21::bigint, 4, 'parcel_ops_manager', 'import', 'CRE-301'::text),
    (22::bigint, 4, 'depot_handler',      'import', 'CRE-302'::text),
    (23::bigint, 4, 'vehicle_crew',       'import', 'CRE-303'::text),
    (24::bigint, 4, 'customer',           'import', NULL::text),
    (25::bigint, 4, 'customer',           'import', NULL::text),
    -- SACCO 5
    (26::bigint, 5, 'parcel_ops_manager', 'import', 'CRE-401'::text),
    (27::bigint, 5, 'depot_handler',      'import', 'CRE-402'::text),
    (28::bigint, 5, 'vehicle_crew',       'import', 'CRE-403'::text),
    (29::bigint, 5, 'customer',           'import', NULL::text),
    (30::bigint, 5, 'customer',           'import', NULL::text),
    -- SACCO 6
    (31::bigint, 6, 'parcel_ops_manager', 'import', 'CRE-501'::text),
    (32::bigint, 6, 'depot_handler',      'import', 'CRE-502'::text),
    (33::bigint, 6, 'vehicle_crew',       'import', 'CRE-503'::text),
    (34::bigint, 6, 'customer',           'import', NULL::text),
    (35::bigint, 6, 'customer',           'import', NULL::text),
    -- SACCO 7
    (36::bigint, 7, 'parcel_ops_manager', 'import', 'CRE-601'::text),
    (37::bigint, 7, 'depot_handler',      'import', 'CRE-602'::text),
    (38::bigint, 7, 'vehicle_crew',       'import', 'CRE-603'::text),
    (39::bigint, 7, 'customer',           'import', NULL::text),
    (40::bigint, 7, 'customer',           'import', NULL::text),
    -- SACCO 8
    (41::bigint, 8, 'parcel_ops_manager', 'import', 'CRE-701'::text),
    (42::bigint, 8, 'depot_handler',      'import', 'CRE-702'::text),
    (43::bigint, 8, 'vehicle_crew',       'import', 'CRE-703'::text),
    (44::bigint, 8, 'customer',           'import', NULL::text),
    (45::bigint, 8, 'customer',           'import', NULL::text),
    -- SACCO 9
    (46::bigint, 9, 'parcel_ops_manager', 'import', 'CRE-801'::text),
    (47::bigint, 9, 'depot_handler',      'import', 'CRE-802'::text),
    (48::bigint, 9, 'vehicle_crew',       'import', 'CRE-803'::text),
    (49::bigint, 9, 'customer',           'import', NULL::text),
    (50::bigint, 9, 'customer',           'import', NULL::text)
) AS m(user_id, sacco_id, role_name, source, external_id)
JOIN roles r ON r.name = m.role_name;

-- Reference data for the new SACCOs (one depot, one route, one vehicle each)
INSERT INTO depots (id, sacco_id, name, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (13, 2, 'Mombasa Terminus', 'file', 'DEP-101', '2026-11-30 14:44:22+03', 5),
    (14, 3, 'Nakuru Depot',     'file', 'DEP-201', '2026-11-30 14:44:22+03', 5),
    (15, 4, 'Kisumu Dock',      'file', 'DEP-301', '2026-11-30 14:44:22+03', 5),
    (16, 5, 'Nyeri Station',    'file', 'DEP-401', '2026-11-30 14:44:22+03', 5),
    (17, 6, 'Garissa Hub',      'file', 'DEP-501', '2026-11-30 14:44:22+03', 5),
    (18, 7, 'Kilifi Stage',     'file', 'DEP-601', '2026-11-30 14:44:22+03', 5),
    (19, 8, 'Eldoret Stage',    'file', 'DEP-701', '2026-11-30 14:44:22+03', 5),
    (20, 9, 'Nakuru North Stage','file', 'DEP-801', '2026-11-30 14:44:22+03', 5);

INSERT INTO routes (id, sacco_id, origin, destination, stages, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (5,  2, 'Mombasa', 'Malindi',  '["Kilifi"]',          'file', 'RTE-101', '2026-11-30 14:44:32+03', 5),
    (6,  3, 'Nakuru',  'Eldoret',  '["Molo"]',            'file', 'RTE-201', '2026-11-30 14:44:32+03', 5),
    (7,  4, 'Kisumu',  'Busia',    '["Ahero"]',           'file', 'RTE-301', '2026-11-30 14:44:32+03', 5),
    (8,  5, 'Nairobi', 'Nanyuki',  '["Nanyuki"]',         'file', 'RTE-401', '2026-11-30 14:44:32+03', 5),
    (9,  6, 'Garissa', 'Mandera',  '["Wajir"]',           'file', 'RTE-501', '2026-11-30 14:44:32+03', 5),
    (10, 7, 'Mombasa', 'Kilifi',   '["Mariakani"]',       'file', 'RTE-601', '2026-11-30 14:44:32+03', 5),
    (11, 8, 'Eldoret', 'Kitale',   '["Moiben"]',          'file', 'RTE-701', '2026-11-30 14:44:32+03', 5),
    (12, 9, 'Nakuru',  'Molo',     '["Rongai"]',          'file', 'RTE-801', '2026-11-30 14:44:32+03', 5);

INSERT INTO vehicles (id, sacco_id, plate, capacity_kg, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (7,  2, 'KMT 100A', 900,  'file', 'VEH-101', '2026-11-30 14:51:41+03', 5),
    (8,  3, 'KRB 200B', 800,  'file', 'VEH-201', '2026-11-30 14:51:41+03', 5),
    (9,  4, 'KCB 300C', 1000, 'file', 'VEH-301', '2026-11-30 14:51:41+03', 5),
    (10, 5, 'KCK 400D', 900,  'file', 'VEH-401', '2026-11-30 14:51:41+03', 5),
    (11, 6, 'KNL 500E', 750,  'file', 'VEH-501', '2026-11-30 14:51:41+03', 5),
    (12, 7, 'KCS 600F', 900,  'file', 'VEH-601', '2026-11-30 14:51:41+03', 5),
    (13, 8, 'KED 700G', 800,  'file', 'VEH-701', '2026-11-30 14:51:41+03', 5),
    (14, 9, 'KNN 800H', 1000, 'file', 'VEH-801', '2026-11-30 14:51:41+03', 5);

INSERT INTO crew_members (id, sacco_id, user_id, name, source, external_id, imported_at, imported_by) OVERRIDING SYSTEM VALUE
VALUES
    (9,  2, 11, 'Said Juma',     'file', 'CRE-101', '2026-11-30 14:51:41+03', 5),
    (10, 2, 12, 'Zainab Ali',    'file', 'CRE-102', '2026-11-30 14:51:41+03', 5),
    (11, 2, 13, 'Omar Hassan',   'file', 'CRE-103', '2026-11-30 14:51:41+03', 5),
    (12, 3, 16, 'Peter Kiprotich','file', 'CRE-201', '2026-11-30 14:51:41+03', 5),
    (13, 3, 17, 'Grace Chepngetich','file','CRE-202', '2026-11-30 14:51:41+03', 5),
    (14, 3, 18, 'David Kipkoech', 'file', 'CRE-203', '2026-11-30 14:51:41+03', 5),
    (15, 4, 21, 'Brian Ouma',    'file', 'CRE-301', '2026-11-30 14:51:41+03', 5),
    (16, 4, 22, 'Mercy Achieng', 'file', 'CRE-302', '2026-11-30 14:51:41+03', 5),
    (17, 4, 23, 'George Onyango','file', 'CRE-303', '2026-11-30 14:51:41+03', 5),
    (18, 5, 26, 'James Mwangi',  'file', 'CRE-401', '2026-11-30 14:51:41+03', 5),
    (19, 5, 27, 'Rose Wanjiku',  'file', 'CRE-402', '2026-11-30 14:51:41+03', 5),
    (20, 5, 28, 'John Kamau',    'file', 'CRE-403', '2026-11-30 14:51:41+03', 5),
    (21, 6, 31, 'Abdirahman Ali','file', 'CRE-501', '2026-11-30 14:51:41+03', 5),
    (22, 6, 32, 'Fadumo Mohamed','file', 'CRE-502', '2026-11-30 14:51:41+03', 5),
    (23, 6, 33, 'Ibrahim Hassan','file', 'CRE-503', '2026-11-30 14:51:41+03', 5),
    (24, 7, 36, 'Juma Mweni',    'file', 'CRE-601', '2026-11-30 14:51:41+03', 5),
    (25, 7, 37, 'Asha Juma',     'file', 'CRE-602', '2026-11-30 14:51:41+03', 5),
    (26, 7, 38, 'Hamis Said',    'file', 'CRE-603', '2026-11-30 14:51:41+03', 5),
    (27, 8, 41, 'Kipchumba Koech','file','CRE-701', '2026-11-30 14:51:41+03', 5),
    (28, 8, 42, 'Chepkorir Mutai','file','CRE-702', '2026-11-30 14:51:41+03', 5),
    (29, 8, 43, 'Kiprotich Bett','file', 'CRE-703', '2026-11-30 14:51:41+03', 5),
    (30, 9, 46, 'Samuel Maina',  'file', 'CRE-801', '2026-11-30 14:51:41+03', 5),
    (31, 9, 47, 'Grace Wanjiku', 'file', 'CRE-802', '2026-11-30 14:51:41+03', 5),
    (32, 9, 48, 'Peter Karanja', 'file', 'CRE-803', '2026-11-30 14:51:41+03', 5);

-- Sequence alignment ----------------------------------------------------
-- Every table's id is an identity column. Inserting an explicit id with
-- OVERRIDING SYSTEM VALUE leaves the identity sequence exactly where it
-- was, so the sequence would hand the next INSERT an id that is already
-- taken — a duplicate-key crash on the first parcel or the first
-- reference-data import.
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
