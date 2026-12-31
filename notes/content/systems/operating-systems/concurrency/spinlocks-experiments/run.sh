#!/usr/bin/env bash
# Runs hold.c nine times per setting in turn: ./run.sh > hold-results.csv
set -euo pipefail
cd "$(dirname "$0")"
gcc -O2 -pthread -o /tmp/hold hold.c
echo "# $(uname -sr), $(gcc --version | head -1)"
echo "# $(nproc) CPUs: $(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2 | sed 's/^ //'), model $(grep -m1 '^model\s' /proc/cpuinfo | tr -dc 0-9), stepping $(grep -m1 stepping /proc/cpuinfo | tr -dc 0-9), $(grep -m1 'cpu MHz' /proc/cpuinfo | cut -d: -f2 | tr -d ' ') MHz cycle counter"
echo "lock,layout,threads,sections_per_sec,hold_ticks_median,min_share"
for rep in $(seq 9); do
  /tmp/hold tas apart 1 500
  for lock in tas backoff ttas; do
    for layout in apart together; do /tmp/hold $lock $layout 4 500; done
  done
done
