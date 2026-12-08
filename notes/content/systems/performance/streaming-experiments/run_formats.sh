#!/bin/sh
# Writes the five files once, then runs PROCS fresh Python processes of
# ROUNDS rounds each; prints one JSON line per scan.
#
#   sh run_formats.sh DATA_DIR 5 3 > formats-results.jsonl
#
# The runs in the note were taken on one core under a lock that excluded
# other benchmarks:
#   flock /tmp/locks/bench.lock taskset -c 2 sh run_formats.sh DIR 5 3
set -eu
D=$1
PROCS=${2:-5}
ROUNDS=${3:-3}
PY=${PY:-python3}
HERE=$(dirname "$0")
[ -f "$D/files.csv" ] || "$PY" -I "$HERE/formats.py" make "$D" >&2
i=1
while [ "$i" -le "$PROCS" ]; do
  "$PY" -I "$HERE/formats.py" scan "$D" "$ROUNDS"
  i=$((i + 1))
done
