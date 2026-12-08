#!/bin/sh
# Runs every measurement once into OUT/results.jsonl (7 runs per configuration).
# Timing runs use vCPUs 2 and 3 only. On the shared machine, run as
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run_bench.sh OUT
# then summarize with: python3 summarize.py OUT/results.jsonl > summary.json
set -e
OUT=${1:-out}
SRC=$(dirname "$0")
mkdir -p "$OUT"
for f in switch_cost create_cost blockzero stack_rss spin; do
  gcc -O2 -Wall -pthread -o "$OUT/$f" "$SRC/$f.c"
done
R=7
J="$OUT/results.jsonl"
: > "$J"
# 1. A system call that does no work, for scale.
taskset -c 2 "$OUT/switch_cost" syscall 2 2000000 $R >> "$J"
# 2. Pipe ping-pong: threads or processes, one CPU or two.
for kind in thread process; do
  taskset -c 2,3 "$OUT/switch_cost" pipe $kind 2 2 200000 $R >> "$J"
  taskset -c 2,3 "$OUT/switch_cost" pipe $kind 2 3 20000 $R >> "$J"
done
# 2b. Two CPUs with SCHED_IDLE spinners, so neither CPU enters the idle loop.
taskset -c 2 chrt --idle 0 "$OUT/spin" 12 &
taskset -c 3 chrt --idle 0 "$OUT/spin" 12 &
sleep 0.2
taskset -c 2,3 "$OUT/switch_cost" pipe thread 2 3 20000 $R | sed 's/"test":"pipe"/"test":"pipe_awake"/' >> "$J"
wait
# 3. Create and reap a thread or a process that does nothing, on one CPU.
taskset -c 2 "$OUT/create_cost" thread 20000 $R >> "$J"
taskset -c 2 "$OUT/create_cost" fork 2000 $R >> "$J"
# 4. OSPP's blockzero with 1 and 2 threads.
for mib in 64 1024; do
  for k in 1 2; do
    taskset -c 2,3 "$OUT/blockzero" $mib $k $R >> "$J"
  done
done
# 5. Memory per idle thread (not timing-sensitive).
for i in 1 2 3; do "$OUT/stack_rss" 1000 >> "$J"; done
