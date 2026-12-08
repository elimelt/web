#!/bin/sh
# Records the scheduler trace of one traced.c scenario into OUT/<name>.txt.
# Needs root and tracefs. On the shared machine, run as
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./trace.sh OUT lifecycle
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./trace.sh OUT pingpong 2 2 4
set -e
OUT=$1; shift
NAME=$(echo "$@" | tr ' ' '-')
T=/sys/kernel/tracing
mountpoint -q $T || mount -t tracefs nodev $T
I=$T/instances/r8threads
[ -d $I ] || mkdir $I
echo 0 > $I/tracing_on
echo mono > $I/trace_clock
echo 2048 > $I/buffer_size_kb
echo 1 > $I/options/event-fork
echo > $I/set_event
for e in sched_switch sched_wakeup sched_wakeup_new sched_process_fork sched_process_exit sched_migrate_task; do
  echo "sched:$e" >> $I/set_event
done
echo > $I/trace
mkdir -p "$OUT"
gcc -O2 -Wall -pthread -o "$OUT/traced" "$(dirname "$0")/traced.c"
"$OUT/traced" $I "$@"
cat $I/trace > "$OUT/$NAME.txt"
echo > $I/set_event
echo > $I/set_event_pid
