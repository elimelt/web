#!/bin/sh
# Records five runs of each traced scenario into OUT/<scenario>-<run>.txt.
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./record_traces.sh OUT
# then: python3 parse_trace.py OUT .
set -e
OUT=${1:-traces}
SRC=$(dirname "$0")
W="$OUT/work"
mkdir -p "$W"
for run in 0 1 2 3 4; do
  "$SRC/trace.sh" "$W" lifecycle
  mv "$W/lifecycle.txt" "$OUT/lifecycle-$run.txt"
  "$SRC/trace.sh" "$W" pingpong 2 2 3
  mv "$W/pingpong-2-2-3.txt" "$OUT/pingpong1cpu-$run.txt"
  "$SRC/trace.sh" "$W" pingpong 2 3 3
  mv "$W/pingpong-2-3-3.txt" "$OUT/pingpong2cpu-$run.txt"
done
