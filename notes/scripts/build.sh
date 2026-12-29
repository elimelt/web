#!/usr/bin/env bash
# Builds the whole site into public/. This is what the deploy and every pull
# request's preview run. NOTES_ONLY=<path> builds only the notes under a path.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export ASTRO_TELEMETRY_DISABLED=1

if [[ ! -f node_modules/.package-lock.json || package-lock.json -nt node_modules/.package-lock.json ]]; then
  npm ci --no-audit --no-fund
fi
python3 scripts/catalog.py check --build
node scripts/legacy.mjs
npm test
npx astro build --silent
node scripts/after.mjs
node scripts/check-output.mjs
# Pull requests also get /look/, to see pages at phone and desktop width.
if [[ "${GITHUB_EVENT_NAME:-}" == pull_request || -n "${LOOK:-}" ]]; then
  mkdir -p public/look && cp scripts/look.html public/look/index.html
fi
