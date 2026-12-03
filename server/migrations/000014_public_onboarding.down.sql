-- ============================================================
-- TracPrac — 000014_public_onboarding.down.sql
-- ============================================================
-- Removes the public onboarding surface. It does NOT remove the people who
-- signed up through it: `users` and `sacco_memberships` rows are identity
-- and belonging, not door configuration. Deleting them would rewrite
-- physical history (custody_events.actor_id) and is forbidden by D2/D17.
DROP FUNCTION IF EXISTS join_sacco(bigint, bigint, text);
DROP FUNCTION IF EXISTS signup_customer(text, text, bigint, text);
DROP FUNCTION IF EXISTS public_sacco(text);
DROP FUNCTION IF EXISTS public_saccos();

ALTER TABLE otp_codes
    DROP COLUMN IF EXISTS window_start,
    DROP COLUMN IF EXISTS issued_count,
    DROP COLUMN IF EXISTS issued_at,
    DROP COLUMN IF EXISTS purpose;

DROP INDEX IF EXISTS saccos_slug_uq;
ALTER TABLE saccos
    DROP COLUMN IF EXISTS public_signup,
    DROP COLUMN IF EXISTS contact_phone,
    DROP COLUMN IF EXISTS tagline,
    DROP COLUMN IF EXISTS slug;
