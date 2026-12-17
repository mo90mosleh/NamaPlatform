#!/usr/bin/env bash
set -euo pipefail
container=${1:?Pass an isolated PostgreSQL container}
database=nama_home_v6_test
for role in anon authenticated service_role; do
 if ! docker exec "$container" psql -U postgres -Atc "select 1 from pg_roles where rolname='$role'" | grep -q 1; then
   docker exec "$container" createuser -U postgres "$role"
 fi
done
docker exec "$container" createdb -U postgres "$database"
bootstrap=$(mktemp)
trap 'docker exec "$container" dropdb -U postgres "$database"; unlink "$bootstrap"' EXIT
sed '/^create role /d' tests/account-lifecycle-bootstrap.sql > "$bootstrap"
files=(
 "$bootstrap"
 supabase/migrations/20261130201000_nama_demo_accounts.sql
 supabase/migrations/20261130202500_nama_demo_position_access.sql
 supabase/migrations/20261130202600_nama_demo_my_goals.sql
 supabase/migrations/20261130203000_nama_demo_login_gate.sql
 supabase/migrations/20261205180827_nama_account_lifecycle.sql
 tests/demo-shared-kpi-fixture.sql
 supabase/migrations/20261218120000_nama_home_v6.sql
 tests/home-v6.sql
)
cat "${files[@]}" | docker exec -i "$container" psql -q -v ON_ERROR_STOP=1 -U postgres -d "$database"
