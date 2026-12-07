#!/bin/sh
# Runs every measurement and writes results/*.jsonl and results.json.
# PostgreSQL refuses to run as root, so the harness runs as the unprivileged
# user PB_USER (default postgres), which must be able to write here. Each chunk
# holds the shared benchmark lock and is pinned to cores 2 and 3.
#
#   PY=/path/to/venv/bin/python ./run.sh     # venv with psycopg[binary] 3.3
set -e
cd "$(dirname "$0")"
PY=${PY:-python3}
U=${PB_USER:-postgres}
OUT=${OUT:-results}
mkdir -p "$OUT"
for chunk in "latency 5" "partition 5" "crash 10"; do
  set -- $chunk
  flock /tmp/locks/bench.lock taskset -c 2,3 runuser -u "$U" -- "$PY" exp.py "$1" "$2" "$OUT/$1.jsonl"
done
flock /tmp/locks/bench.lock taskset -c 2,3 runuser -u "$U" -- "$PY" proxy_rtt.py "$OUT/proxy_rtt.json"
python3 summarize.py "$OUT" > results.json
