#!/usr/bin/env bash
# Record the four workloads three times each, convert the traces to Coda
# operations, and summarize. Usage: ./run_all.sh OUTDIR
# Needs LUA_SRC and WHEELS as described in workloads.sh.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "$1")
for run in 1 2 3; do
  for wl in build git pip edit; do
    "$here/workloads.sh" "$wl" "$run" "$out" > /dev/null
    python3 "$here/strace2ops.py" "$out/$wl-$run.strace" "$out/$wl-$run.before.json" \
      "$out/$wl-$run.after.json" "$out/$wl-$run.ops.jsonl"
  done
done
python3 "$here/summarize.py" "$out" "$here/results.json"
