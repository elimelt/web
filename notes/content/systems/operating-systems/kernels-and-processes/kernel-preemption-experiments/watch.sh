#!/bin/sh
# sudo sh watch.sh NAME: every wake of a task called NAME,
# the switch that gave it the CPU, and the stack at that switch.
cd /sys/kernel/tracing || exit
wake=events/sched/sched_waking
switch=events/sched/sched_switch
stop() {
  echo 0 > $wake/enable
  echo 0 > $switch/enable
  echo '!stacktrace' > $switch/trigger
  echo 0 > $wake/filter
  echo 0 > $switch/filter
}
trap stop EXIT
trap exit INT TERM

echo "comm == \"$1\"" > $wake/filter
echo "next_comm == \"$1\"" > $switch/filter
echo "stacktrace if next_comm == \"$1\"" > $switch/trigger
echo 1 > $wake/enable
echo 1 > $switch/enable
cat trace_pipe
