#!/usr/bin/env bash
# Create the NON-owner application role before the migrations run.
#
# The request path connects as tracparc_app because PostgreSQL RLS scopes
# every query to the caller's SACCO, and RLS only means anything if the
# connecting role is an ordinary role (ANCHOR D3, §9.8). The migrations
# GRANT table rights to tracparc_app, so the role must EXIST before the
# first migration runs — otherwise the GRANT fails and the schema never
# comes up.
#
# The owner role (tracparc_owner) is created by the postgres image itself
# from POSTGRES_USER. This script only adds the app role, and it is
# idempotent, so a re-run against an existing volume is harmless.
set -euo pipefail

app_password="${TRACPARC_APP_PASSWORD:-tracparc_app}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<EOSQL
DO \$do\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tracparc_app') THEN
    CREATE ROLE tracparc_app LOGIN PASSWORD '${app_password}';
  END IF;
END
\$do\$;

-- The app role must not be a superuser and must not bypass RLS: the entire
-- tenant-isolation guarantee rests on it being an ordinary role. Migration
-- 000008 asserts the same invariant on the database.
ALTER ROLE tracparc_app NOSUPERUSER NOBYPASSRLS;
EOSQL
