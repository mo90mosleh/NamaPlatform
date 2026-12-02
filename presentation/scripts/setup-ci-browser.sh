#!/usr/bin/env bash
set -euo pipefail

for browser in chromium google-chrome google-chrome-stable; do
  if executable=$(command -v "$browser"); then
    "$executable" --version
    echo "NAMA_CHROMIUM_PATH=$executable" >> "$GITHUB_ENV"
    exit 0
  fi
done

mkdir -p test-results
if ! npx playwright install chromium > test-results/chromium-install.log 2>&1; then
  tail -40 test-results/chromium-install.log
  echo '::error::Chromium installation failed. See chromium-install.log in the workflow artifacts.'
  exit 1
fi
