-- ============================================================
-- TracPrac — 000015_staff_onboarding.down.sql
-- ============================================================
-- Invitations are operational history, not custody records; dropping them on
-- a rollback is acceptable. Memberships they created are NOT deleted (D2,
-- D17): the belonging stays, only its invitation link goes.

DROP FUNCTION IF EXISTS staff_invitation_accept(text, text);
DROP FUNCTION IF EXISTS staff_invitation_lookup(text);

ALTER TABLE sacco_memberships
    DROP CONSTRAINT IF EXISTS sacco_memberships_invitation_fk;

-- Invitation OTPs cannot exist once the purpose is removed.
DELETE FROM otp_codes WHERE purpose = 'invitation';
ALTER TABLE otp_codes DROP CONSTRAINT otp_codes_purpose_check;
ALTER TABLE otp_codes ADD CONSTRAINT otp_codes_purpose_check
    CHECK (purpose IN ('signin','signup'));

DROP TABLE IF EXISTS staff_invitations;
