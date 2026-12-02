#!/usr/bin/env bash
set -euo pipefail

container=${1:?Pass a disposable PostgreSQL container ID}
database=nama_account_lifecycle_test
docker exec "$container" createdb -U postgres "$database"
trap 'docker exec "$container" dropdb -U postgres "$database"' EXIT
cat tests/account-lifecycle-bootstrap.sql \
  supabase/migrations/20261130201000_nama_demo_accounts.sql \
  supabase/migrations/20261130202500_nama_demo_position_access.sql \
  supabase/migrations/20261130202600_nama_demo_my_goals.sql \
  supabase/migrations/20261130203000_nama_demo_login_gate.sql \
  supabase/migrations/20261202130000_nama_account_lifecycle.sql \
  tests/account-lifecycle.sql |
  docker exec -i "$container" psql -q -v ON_ERROR_STOP=1 -U postgres -d "$database"
