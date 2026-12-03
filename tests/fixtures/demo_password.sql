-- ============================================================
-- TracPrac — shared demo credential (everyday sign-in, D10)
-- ============================================================
-- Everyday sign-in is phone + password (ANCHOR §17 D10). The one-time
-- code stays for first sign-in, password reset and the 30-day
-- re-verification — but a DEMO must not depend on reading a code out of
-- a server log while presenting. So the demo accounts share ONE password:
--
--     tracparc2026
--
-- This is a DEMO credential for a local database. Never load it into a
-- real SACCO database (same warning as tests/fixtures/seed.sql).
--
-- The hash is bcrypt cost 12 (auth.PasswordCost). ONE hash serves every
-- account: the salt lives inside the hash, so the same row verifies the
-- same plaintext wherever it is copied.
--
-- last_otp_verified_at is stamped so the password path does not demand a
-- fresh code: D10's re-verification window is 30 days, and a demo should
-- not fall back to the code flow just because the seed is old. Re-apply
-- this file (make demo-password) to refresh the window.
--
-- The accounts are matched by PHONE, not by id: the same demo people are
-- created by the seed fixture AND by the pilot-registry import (which
-- reconciles by phone), so their ids differ between databases while the
-- phone stays stable.
-- ============================================================

INSERT INTO user_credentials (user_id, password_hash, last_otp_verified_at, updated_at)
SELECT u.id,
       '$2a$12$xidrl/tJoPnCIvUGJHW01u0NvuPjlRy3EqIVg8Ly2OkvZo9Sej1V6',
       now(),
       now()
FROM users u
WHERE regexp_replace(u.phone, '[^0-9]', '', 'g') IN
      ('254700000001',   -- Amina Otieno  · parcel_ops_manager
       '254700000002',   -- Joseph Kimani · vehicle_crew
       '254700000004',   -- Grace Wanjiru  · customer
       '254700000005',   -- Faith Achieng  · depot_handler
       '254700000006')   -- Moses Njoroge  · tech_admin (demo database only)
ON CONFLICT (user_id) DO UPDATE
SET password_hash        = EXCLUDED.password_hash,
    last_otp_verified_at = now(),
    failed_attempts      = 0,
    locked_until         = NULL,
    updated_at           = now();
