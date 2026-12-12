#!/usr/bin/env bash
set -euo pipefail
container=${1:?Pass a disposable PostgreSQL container ID}
checkpoint=${2:-all}
database=nama_commercial_test
docker exec "$container" createdb -U postgres "$database"
trap 'docker exec "$container" dropdb -U postgres "$database"' EXIT
sql() {
  cat "$@" | docker exec -i "$container" psql -q -v ON_ERROR_STOP=1 -U postgres -d "$database"
}
sql tests/fixtures/commercial-bootstrap.sql schema.sql security.sql portal/pages-auth.sql portal/kpi-org-links.sql \
  tests/fixtures/commercial-data.sql supabase/commercial/01-kpi-storage.sql tests/commercial-storage.sql
printf '%s\n' 'Commercial KPI storage assertions passed'
if [[ "$checkpoint" == storage ]]; then exit 0; fi
sql supabase/commercial/02-entitlements.sql tests/commercial-policy.sql
printf '%s\n' 'Commercial entitlement publication assertions passed'
if [[ "$checkpoint" == policy ]]; then exit 0; fi
sql tests/fixtures/commercial-access.sql supabase/commercial/03-rpc-boundary.sql tests/commercial-access.sql
printf "%s\n" "Commercial access and snapshot assertions passed"
