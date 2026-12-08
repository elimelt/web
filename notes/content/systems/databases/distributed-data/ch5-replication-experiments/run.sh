#!/bin/sh
# Runs trials 1..5 of lagexp.py, one per hold of the shared benchmark lock,
# pinned to cores 2 and 3, then summarizes them into results.json.
# PostgreSQL refuses to run as root, so each trial runs as the unprivileged
# user LAG_USER (default postgres), which must be able to write BASE.
#
#   PY=/path/to/venv/bin/python BASE=/path/to/scratch ./run.sh   # venv with psycopg[binary] 3.3
set -e
cd "$(dirname "$0")"
PY=${PY:-python3}
U=${LAG_USER:-postgres}
BASE=${BASE:-/tmp/lagexp}
OUT=${OUT:-results}
mkdir -p "$OUT"
for t in 1 2 3 4 5; do
  flock /tmp/locks/bench.lock taskset -c 2,3 runuser -u "$U" -- "$PY" lagexp.py "$t" "$BASE/run" > "$OUT/trial-$t.jsonl"
done
python3 summarize.py "$OUT" > results.json
