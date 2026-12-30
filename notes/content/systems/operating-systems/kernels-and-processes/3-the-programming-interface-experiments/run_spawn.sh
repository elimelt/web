#!/bin/sh
# Runs spawn_bench at five parent sizes, then at the largest with 2 MiB pages,
# pinned to CPUs 2 and 3. Output: one line per method, parent size and repetition.
#   gcc -O2 -Wall -o spawn_bench spawn_bench.c
#   taskset -c 2,3 ./run_spawn.sh > spawn_results.jsonl
set -e
BIN=${BIN:-./spawn_bench}
for mib in 0 64 256 512 1024; do
  "$BIN" "$mib" 5 100
done
"$BIN" 1024 5 100 huge
