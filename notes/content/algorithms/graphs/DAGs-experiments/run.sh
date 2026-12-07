#!/bin/sh
# Timed clean builds for the DAG scheduling experiment.
#
#   sh run.sh NINJA BUILD_DIR JOBS CPUS OUT_PREFIX RUNS
#
# Each run deletes the build outputs and the build log, then rebuilds the
# default target with NINJA -j JOBS pinned to CPUS, holding the shared bench
# lock. It copies .ninja_log to OUT_PREFIX-<run>.log and appends the wall
# time in milliseconds to OUT_PREFIX-wall.txt.
set -eu
NINJA=$1 DIR=$2 JOBS=$3 CPUS=$4 OUT=$5 RUNS=$6
i=1
while [ "$i" -le "$RUNS" ]; do
  "$NINJA" -C "$DIR" -t clean >/dev/null
  rm -f "$DIR/.ninja_log"
  flock /tmp/locks/bench.lock sh -c "
    s=\$(date +%s%N)
    taskset -c $CPUS '$NINJA' -C '$DIR' -j $JOBS >/dev/null
    e=\$(date +%s%N)
    echo \$(( (e - s) / 1000000 )) >> '$OUT-wall.txt'
  "
  cp "$DIR/.ninja_log" "$OUT-$i.log"
  i=$((i + 1))
done
