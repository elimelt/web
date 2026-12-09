#!/bin/sh
# Runs every configuration of the pool_bench measurement, five seeds each,
# appending one line per run to results.jsonl (rerunning skips finished runs).
# Each chunk holds the shared benchmark lock for about five minutes.
# Build first: gcc -O2 -pthread -o pool_bench pool_bench.c -lm
cd "$(dirname "$0")"
PY=${PY:-python3}
for spec in "exp 0.5" "exp 0.7" "exp 0.8" "exp 0.9" "bimodal 0.7" "bimodal 0.9"; do
  set -- $spec
  n=$(python3 -c "print(int(80000*$2))")
  flock /tmp/locks/bench.lock taskset -c 2,3 $PY run_pool.py results.jsonl 4 $1 $n 5 $2
done
