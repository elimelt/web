#!/bin/sh
# Sweep used in the note: 3 topologies x 3 resynchronization periods x 3 seeds,
# 30 s each, with mu = 0: loopback delays went below the 20 us first tried
# (as low as 9 us in the sweep), and IR2' needs mu to be a true lower bound.
# Raw per-run JSON goes to $RAW (default ./raw). On the shared
# machine each seed ran as one chunk under the benchmark lock:
#   SEEDS=1 flock /tmp/locks/bench.lock taskset -c 2,3 sh run_all.sh
# then: python3 analyze.py raw/*.json > summary.json; python3 summarize.py summary.json
RAW=${RAW:-raw}
SEEDS=${SEEDS:-"1 2 3"}
mkdir -p "$RAW"
for seed in $SEEDS; do
  for topo in complete ring line; do
    for tau in 0.1 0.5 2.0; do
      python3 sync_run.py --topology $topo --n 4 --tau $tau --duration 30 --mu 0 --seed $seed \
        --out "$RAW/$topo-$tau-$seed.json"
    done
  done
done
