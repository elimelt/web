#!/bin/sh
# Runs spawn_bench at four parent sizes, holding the shared benchmark lock and
# pinned to CPUs 2 and 3. Output: spawn_results.jsonl (one line per method,
# parent size and repetition).
#   gcc -O2 -Wall -o spawn_bench spawn_bench.c
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run_spawn.sh > spawn_results.jsonl
set -e
BIN=${BIN:-./spawn_bench}
for mib in 0 64 256 1024; do
  "$BIN" "$mib" 5 200
done
