#!/usr/bin/env bash
# Real Auth and PostgREST on a disposable container network with loopback-only ingress.
set -euo pipefail
export DOCKER_HOST=unix:///var/run/docker.sock
network=$(docker network create "nama-auth-test-$$")
database=
auth=
rest=
cleanup() {
  for container in "$auth" "$rest" "$database"; do
    if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null || true; fi
  done
  docker network rm "$network" >/dev/null
}
trap cleanup EXIT
database=$(docker run --rm --detach --network "$network" --network-alias database -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17)
for attempt in $(seq 1 30); do
  if docker logs "$database" 2>&1 | rg -q 'PostgreSQL init process complete' && docker exec "$database" pg_isready -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec -i "$database" psql -v ON_ERROR_STOP=1 -q -U postgres <<'SQL'
create role auth_fixture login superuser;
create schema auth authorization auth_fixture;
alter role auth_fixture set search_path to auth,public;
create role anon;
create role authenticated;
create role service_role bypassrls;
create role commercial_gateway login noinherit;
grant anon, authenticated, service_role to commercial_gateway;
SQL
export NAMA_TEST_JWT_SECRET='local-phase-five-fixture-signing-key-only-3f9aa'
auth=$(docker run --detach --network "$network" -p 127.0.0.1::9999 \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=https://nama-auth-fixture.example \
  -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_DATABASE_URL=postgres://auth_fixture@database/postgres \
  -e GOTRUE_DB_NAMESPACE=auth -e GOTRUE_SITE_URL=https://nama-auth-fixture.example \
  -e GOTRUE_JWT_SECRET="$NAMA_TEST_JWT_SECRET" -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_EXP=3600 \
  -e GOTRUE_DISABLE_SIGNUP=true supabase/gotrue:v2.184.0)
auth_port=$(docker port "$auth" 9999/tcp) || { docker logs "$auth" --tail 8; exit 1; }
export NAMA_TEST_AUTH="http://$auth_port"
for attempt in $(seq 1 30); do
  if curl --silent --max-time 1 --output /dev/null --fail "$NAMA_TEST_AUTH/health"; then break; fi
  if [[ "$attempt" == 30 || $(docker inspect -f "{{.State.Running}}" "$auth") != true ]]; then docker logs "$auth" --tail 8; exit 1; fi
  sleep 1
done
cat tests/fixtures/commercial-provider-helpers.sql schema.sql security.sql portal/pages-auth.sql portal/kpi-org-links.sql supabase/commercial/0*.sql |
  docker exec -i "$database" psql -v ON_ERROR_STOP=1 -q -U postgres
rest=$(docker run --rm --detach --network "$network" -p 127.0.0.1::3000 \
  -e PGRST_DB_URI=postgres://commercial_gateway@database/postgres -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$NAMA_TEST_JWT_SECRET" postgrest/postgrest:v13.0.4)
export NAMA_TEST_REST="http://$(docker port "$rest" 3000/tcp)" NAMA_TEST_PG_CONTAINER="$database"
for attempt in $(seq 1 30); do
  if curl --silent --max-time 1 --output /dev/null --fail "$NAMA_TEST_REST/"; then break; fi
  sleep 1
done
node tests/commercial-provider.mjs
