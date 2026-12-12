#!/usr/bin/env bash
# PostgreSQL and PostgREST are disposable. Only the test HTTP endpoint is published, on loopback.
set -euo pipefail
export DOCKER_HOST=unix:///var/run/docker.sock
network=$(docker network create "nama-commercial-test-$$")
database=
gateway=
cleanup() {
  if [[ -n "$gateway" ]]; then docker stop "$gateway" >/dev/null || true; fi
  if [[ -n "$database" ]]; then docker stop "$database" >/dev/null || true; fi
  docker network rm "$network" >/dev/null
}
trap cleanup EXIT
database=$(docker run --rm --detach --network "$network" --network-alias database -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17)
for attempt in $(seq 1 30); do
  if docker logs "$database" 2>&1 | rg -q 'PostgreSQL init process complete' && docker exec "$database" pg_isready -U postgres >/dev/null; then break; fi
  sleep 1
done
cat tests/fixtures/commercial-bootstrap.sql schema.sql security.sql portal/pages-auth.sql portal/kpi-org-links.sql \
  tests/fixtures/commercial-data.sql tests/fixtures/commercial-access.sql supabase/commercial/0*.sql |
  docker exec -i "$database" psql -v ON_ERROR_STOP=1 -q -U postgres
docker exec -i "$database" psql -v ON_ERROR_STOP=1 -q -U postgres <<'SQL'
create role commercial_gateway login noinherit;
grant authenticated, anon to commercial_gateway;
insert into nama_commercial.deployment(deployment_id,organization_id)
values('commercial-fixture','a0000000-0000-4000-8000-000000000001');
SQL
export NAMA_TEST_JWT_SECRET='local-fixture-signing-key-only-9b17d7'
gateway=$(docker run --rm --detach --network "$network" -p 127.0.0.1::3000 \
  -e PGRST_DB_URI=postgres://commercial_gateway@database/postgres \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$NAMA_TEST_JWT_SECRET" postgrest/postgrest:v13.0.4)
port=$(docker port "$gateway" 3000/tcp)
export NAMA_TEST_REST="http://$port" NAMA_TEST_PG_CONTAINER="$database"
for attempt in $(seq 1 30); do
  if curl --silent --max-time 1 --output /dev/null --fail "$NAMA_TEST_REST/"; then break; fi
  sleep 1
done
node --import tsx tests/commercial-rest.mjs
