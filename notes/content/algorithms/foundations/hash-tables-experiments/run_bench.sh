#!/bin/sh
# Lookup timing sweep (experiment 2). Each seed is one chunk under the
# shared bench lock, pinned to cores 2 and 3. Output: bench.csv
#   scheme,lg,seed,alpha,mode,ns_per_op
set -e
B=${BIN:-.}
OUT=${OUT:-bench.csv}
echo "scheme,lg,seed,alpha,mode,ns" > "$OUT"
for seed in 1 2 3 4 5; do
  flock /tmp/locks/bench.lock taskset -c 2,3 sh -c "
    for lg in 16 24; do
      for s in chain lp rh sw; do $B/bench \$s \$lg $seed; done
      $B/bench_std \$lg $seed
    done" >> "$OUT"
done
