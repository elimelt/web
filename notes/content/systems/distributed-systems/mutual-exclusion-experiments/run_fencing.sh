#!/bin/sh
# Lease lock with and without fencing; writes one JSON line per run.
# Run on 2 cores at low priority:  nice -n 10 taskset -c 0,1 sh run_fencing.sh > fencing.jsonl
for seed in 1 2 3; do
  for pause in 0.5 2; do
    for fenced in 0 1 2; do
      python3 fencing.py run --fenced $fenced --pause-ttl $pause --pause-every-ms 250 --seconds 20 --seed $seed
    done
  done
done
