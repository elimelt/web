#!/bin/sh
# Runs both sweeps: one process per (fanout, people, seed), pinned to CPUs 2-3.
# Each seed's runs hold the shared benchmark lock once (about four minutes).
# Appends JSON lines to results/.
set -e
cd "$(dirname "$0")"
mkdir -p results
B="taskset -c 2,3 python3 -I bench.py"
for seed in 1 2 3; do
  flock /tmp/locks/bench.lock sh -c "
    # Sweep A: fixed hierarchy (fanout 8, 23,405 locations), people varied.
    for p in 1000 10000 100000; do $B --fanout 8 --people \$p --seed $seed --reps 5; done >> results/sweep_people.jsonl
    $B --fanout 8 --people 1000000 --seed $seed --reps 3 --skip cte_forward >> results/sweep_people.jsonl
    # Sweep B: fixed people (10,000), hierarchy varied.
    for f in 4 8 12 16; do $B --fanout \$f --people 10000 --seed $seed --reps 5; done >> results/sweep_fanout.jsonl"
done
