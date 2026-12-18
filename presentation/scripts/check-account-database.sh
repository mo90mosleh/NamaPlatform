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
  supabase/migrations/20261205180827_nama_account_lifecycle.sql \
  tests/account-lifecycle.sql \
  tests/demo-shared-kpi-fixture.sql \
  supabase/migrations/20261214223400_nama_demo_shared_kpi_v110.sql \
  supabase/migrations/20261216211421_chart_levels_and_kpi_import.sql \
  supabase/migrations/20261217120000_demo_person_positions.sql \
  supabase/migrations/20261218065703_nama_home_v6.sql \
  tests/demo-shared-kpi-write.sql \
  tests/demo-shared-kpi-profile.sql \
  tests/demo-shared-kpi-read.sql \
  tests/chart-levels-import.sql \
  tests/demo-person-positions.sql \
  tests/home-v6.sql |
  docker exec -i "$container" psql -q -v ON_ERROR_STOP=1 -U postgres -d "$database"
