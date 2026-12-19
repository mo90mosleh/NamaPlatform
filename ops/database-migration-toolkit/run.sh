#!/usr/bin/env bash
set -euo pipefail
toolkit_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec python3 "$toolkit_dir/toolkit.py" "$@"
