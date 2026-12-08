#!/bin/sh
# Record 5 independent py-spy profiles of the Markdown workload at 10, 100 and 1000 Hz.
#   flock /tmp/locks/bench.lock taskset -c 2,3 sh record_profiles.sh VENV CORPUS OUTDIR
set -e
VENV=$1; CORPUS=$2; OUT=$3
HERE=$(dirname "$0")
mkdir -p "$OUT"
for run in 1 2 3 4 5; do
  for rate in 10 100 1000; do
    "$VENV/bin/py-spy" record -r "$rate" -F -f raw -o "$OUT/r${rate}_${run}.txt" -- \
      "$VENV/bin/python" "$HERE/workload.py" "$CORPUS" 8 > "$OUT/r${rate}_${run}.log" 2>&1
    tail -n 3 "$OUT/r${rate}_${run}.log" | grep -E 'files=|Samples' | tr '\n' ' '; echo " rate=$rate run=$run"
  done
done
