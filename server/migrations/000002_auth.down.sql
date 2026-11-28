DROP FUNCTION IF EXISTS auth_consume_refresh_token(text);
DROP FUNCTION IF EXISTS auth_store_refresh_token(bigint, text, double precision);
DROP FUNCTION IF EXISTS login_identity(text, bigint);
DROP TABLE IF EXISTS otp_codes;