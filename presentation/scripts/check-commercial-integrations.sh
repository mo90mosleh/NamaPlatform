#!/usr/bin/env bash
# The container is a disposable PostgreSQL test instance created by the caller.
set -euo pipefail
export DOCKER_HOST=unix:///var/run/docker.sock
container=${1:?A disposable test container is required}
cat tests/fixtures/commercial-bootstrap.sql schema.sql security.sql portal/pages-auth.sql portal/kpi-org-links.sql \
  tests/fixtures/commercial-data.sql tests/fixtures/commercial-access.sql supabase/commercial/0*.sql \
  tests/fixtures/commercial-integration-policy.sql tests/commercial-accounts.sql tests/commercial-capabilities.sql |
  docker exec -i "$container" psql -v ON_ERROR_STOP=1 -q -U postgres

printf "Commercial account, Namayar, Namasaz and Power BI SQL assertions passed.\n"
