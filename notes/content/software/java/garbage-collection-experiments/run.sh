#!/usr/bin/env bash
# Runs one repetition of the collector x heap-size grid for the given collectors.
# Usage (one chunk of at most ~5 minutes, pinned to CPUs 2,3, under the shared bench lock):
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run.sh <classes-dir> <out-dir> <rep> serial parallel g1
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run.sh <classes-dir> <out-dir> <rep> zgen shen
# A configuration whose JSON already exists is skipped.
set -euo pipefail
CLASSES=$1; OUT=$2; REP=$3; shift 3
COLLECTORS=${*:-"serial parallel g1 zgen shen"}
HEAPS="300 600 1200"          # MB: 1.5x, 3x, 6x the ~200 MB live set
WORKLOAD="--live-mb 200 --threads 2 --reads 4 --garbage 4096 --churn 0.05 --warmup 5 --closed 10 --open 12 --open-rate 100000"
mkdir -p "$OUT"
export JAVA_TOOL_OPTIONS=
for gc in $COLLECTORS; do
  case $gc in
    serial)   FLAGS="-XX:+UseSerialGC" ;;
    parallel) FLAGS="-XX:+UseParallelGC" ;;
    g1)       FLAGS="-XX:+UseG1GC" ;;
    zgen)     FLAGS="-XX:+UseZGC -XX:+ZGenerational" ;;
    shen)     FLAGS="-XX:+UseShenandoahGC" ;;
  esac
  for heap in $HEAPS; do
    tag="$gc-$heap-r$REP"
    if [[ -s "$OUT/$tag.json" ]]; then echo "skip $tag"; continue; fi
    java -XX:ActiveProcessorCount=2 $FLAGS -Xms${heap}m -Xmx${heap}m \
      -Xlog:gc*,safepoint:file="$OUT/$tag.log":uptime,tags \
      -cp "$CLASSES" GcBench $WORKLOAD --seed "$REP" > "$OUT/$tag.json" 2> "$OUT/$tag.err" || echo "FAILED $tag"
    echo "done $tag $(date +%T)"
  done
done
