#!/usr/bin/env bash
# macOS / Linux launcher
set -e
cd "$(dirname "$0")/desktop"
command -v node >/dev/null || { echo "Install Node.js LTS first (https://nodejs.org)"; exit 1; }
[ -d node_modules/electron ] || npm install --no-audit --no-fund
[ -f ../frontend/dist/index.html ] || npm run build-ui
exec npx electron .
