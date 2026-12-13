#!/usr/bin/env bash
# Postgres calls this only while initializing an empty PGDATA volume.
set -euo pipefail
psql --no-psqlrc --set ON_ERROR_STOP=1 --username postgres --dbname "$POSTGRES_DB" <<'SQL'
\getenv auth_password NAMA_AUTH_DB_PASSWORD
\getenv api_password NAMA_API_DB_PASSWORD
\getenv deployment NAMA_DEPLOYMENT_ID
\getenv organization NAMA_ORG_ID
\getenv instance NAMA_INSTANCE_ID
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE supabase_auth_admin LOGIN PASSWORD :'auth_password';
CREATE ROLE nama_api LOGIN NOINHERIT PASSWORD :'api_password';
GRANT anon, authenticated, service_role TO nama_api;
CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
ALTER ROLE supabase_auth_admin SET search_path TO auth, public;
CREATE SCHEMA nama_instance;
REVOKE ALL ON SCHEMA nama_instance FROM PUBLIC;
CREATE TABLE nama_instance.identity(
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  deployment_id text NOT NULL, organization_id uuid NOT NULL, instance_id uuid NOT NULL
);
INSERT INTO nama_instance.identity(deployment_id,organization_id,instance_id)
VALUES (:'deployment', :'organization', :'instance');
COMMIT;
SQL
