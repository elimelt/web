#!/bin/sh
# Runs every experiment and appends JSON lines to results.jsonl.
# Two-thread tests run on CPUs 2 and 3; IRIW needs four threads and runs on
# CPUs 0-3. On the shared machine each chunk holds the bench lock (one
# acquisition per chunk, each chunk well under ten minutes).
set -eu
B=${BIN:-.}
OUT=${OUT:-results.jsonl}
N=${N:-10000000}
RUNS=${RUNS:-5}
LOCK="flock /tmp/locks/bench.lock"
gcc -O2 -pthread -o "$B/litmus" litmus.c
gcc -O2 -o "$B/fence_cost" fence_cost.c
gcc -O2 -pthread -o "$B/pingpong" pingpong.c
export B N

case "${1:-all}" in topology|all)
  lscpu -e > lscpu-e.txt
  $LOCK sh -c 'for p in "0 1" "0 2" "0 3" "1 2" "1 3" "2 3"; do
    for r in 1 2 3; do taskset -c 0-3 "$B/pingpong" $p; done; done' >> "$OUT" ;;
esac
case "${1:-all}" in litmus|all)
  # one chunk = every two-thread test once, then IRIW once on all four CPUs
  for run in $(seq "$RUNS"); do
    $LOCK sh -c '
      for t in sb sb_mfence sb_xchg sb_c_seqcst sb_c_relacq sb_c_relaxed mp lb 2+2w; do
        taskset -c 2,3 "$B/litmus" $t $N 2,3
      done
      taskset -c 0-3 "$B/litmus" iriw $N 0,1,2,3' | sed "s/^{/{\"run\":$run,/" >> "$OUT"
  done ;;
esac
case "${1:-all}" in peterson|all)
  $LOCK sh -c 'for run in 1 2 3 4 5; do
      taskset -c 2,3 "$B/litmus" peterson $N 2,3 | sed "s/^{/{\"run\":$run,/"
      taskset -c 2,3 "$B/litmus" peterson_mfence $N 2,3 | sed "s/^{/{\"run\":$run,/"
    done' >> "$OUT" ;;
esac
case "${1:-all}" in cost|all)
  $LOCK taskset -c 2 "$B/fence_cost" 50000000 5 >> "$OUT" ;;
esac
