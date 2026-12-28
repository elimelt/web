#!/usr/bin/env bash
# Adds the Astro trial (notes/next) on top of the built Quartz site, so a pull
# request's preview serves both and links between them work. Runs only for pull
# requests, or with NOTES_NEXT=1: a push to main still builds the live site
# from Quartz alone.
set -euo pipefail

if [[ "${GITHUB_EVENT_NAME:-}" != "pull_request" && "${NOTES_NEXT:-}" != "1" ]]; then
  exit 0
fi
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/next"
npm ci --no-audit --no-fund
npm test
ASTRO_TELEMETRY_DISABLED=1 npm run build
cp -R dist/. "$ROOT/public/"
echo "Added $(find dist -name '*.html' | wc -l) page(s) from notes/next"
