#!/usr/bin/env bash
set -euo pipefail
repo=${1:?Repository root}
revision=${2:?Git commit}
instance=${3:?Instance directory}
release=${4:?Static release ID}
out=$instance/site
if [[ -f "$out/$release/index.html" ]]; then exit 0; fi
stage=$(mktemp -d "$out/.build.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
trust=()
if [[ -n ${NAMA_BUILD_CA_FILE:-} ]]; then
  bundle=$(realpath -e -- "$NAMA_BUILD_CA_FILE")
  trust=(--mount "type=bind,src=$bundle,dst=/etc/nama-build-ca.pem,readonly" -e NODE_EXTRA_CA_CERTS=/etc/nama-build-ca.pem)
fi
# The build sees only committed presentation files and the public connection JSON.
git -C "$repo" archive "$revision:presentation" |
  docker run --rm -i "${trust[@]}" --user "$(id -u):$(id -g)" \
    -v "$stage:/out" -v "$instance/.state/connection.json:/connection.json:ro" \
    node:24.11.1-bookworm-slim bash -euc '
      export npm_config_cache=/tmp/nama-npm
      source_dir=$(mktemp -d)
      cd "$source_dir"
      tar -xf -
      npm ci --no-audit --no-fund
      npm run build
      node scripts/build-commercial-pages.mjs /connection.json
      cp -r commercial-pages/. /out/
    '
chmod 755 "$stage"
mv -T -- "$stage" "$out/$release"
printf 'Built and verified commercial frontend %s.\n' "$release"
