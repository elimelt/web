#!/bin/sh
# Per-line one-way handoff latency between vCPUs 2 and 3, three processes
# (seeds 1-3), each 9 passes over 2048 lines with 300 round trips per sample.
# On the shared machine, wrap it as
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run_handoff.sh OUTDIR
# then summarize with: python3 summarize_handoff.py OUTDIR > handoff-summary.json
set -e
cd "$(dirname "$0")"
OUT=${1:-out}
mkdir -p "$OUT"
gcc -O2 -Wall -pthread -o "$OUT/line_handoff" line_handoff.c
for seed in 1 2 3; do
  "$OUT/line_handoff" 2 3 2048 9 300 "$seed" > "$OUT/handoff-seed$seed.txt"
done
