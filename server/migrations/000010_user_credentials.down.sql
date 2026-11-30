DROP FUNCTION IF EXISTS auth_login_failure(bigint);
DROP FUNCTION IF EXISTS auth_login_success(bigint);
DROP FUNCTION IF EXISTS auth_set_password(bigint, text);
DROP FUNCTION IF EXISTS auth_touch_otp_verified(bigint);
DROP FUNCTION IF EXISTS auth_credentials_by_user(bigint);
DROP FUNCTION IF EXISTS auth_credentials_by_phone(text);
DROP TABLE IF EXISTS user_credentials;
