DROP POLICY IF EXISTS users_read_retired ON users;
DROP FUNCTION IF EXISTS auth_set_person_retired(bigint, boolean);
DROP TABLE IF EXISTS membership_events;
