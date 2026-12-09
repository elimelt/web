#!/bin/sh
# Runs every configuration reported in the note, one lock hold per chunk,
# pinned to cores 2 and 3. PostgreSQL refuses to run as root, so the harness
# runs as the unprivileged user postgres, which must be able to write $BASE.
#   PY=/path/to/venv/bin/python BASE=/path/writable/by/postgres ./run.sh
set -e
cd "$(dirname "$0")"
PY=${PY:-python3}
BASE=${BASE:-/tmp/leasebench}
OUT=${OUT:-$BASE/results}
mkdir -p "$OUT"
run() { flock /tmp/locks/bench.lock taskset -c 2,3 runuser -u postgres -- "$PY" leasebench.py --base "$BASE/run" "$@"; }
# Zipf workload: 10,000 keys, 16 readers, 2 writers at 500 writes/s, 15 s, 5 seeds.
run --out "$OUT/zipf.json" --seconds 15 --seeds 5
# One hot key: 1 writer at 20 writes/s, 10 s, 3 seeds, 4/16/32 readers.
for n in 4 16 32; do
  run --out "$OUT/hot-$n.json" --keys 1 --writers 1 --write-rate 20 --readers $n --seconds 10 --seeds 3
done
