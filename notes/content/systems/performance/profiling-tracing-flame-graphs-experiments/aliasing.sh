#!/bin/sh
# Five runs each: in-process periodic sampler at 100 Hz and at 99 Hz, armed 0.5, 2.5, 4.5,
# 6.5 and 8.5 ms into the workload's 10 ms period, and py-spy at a mean of 100 Hz.
#   flock /tmp/locks/bench.lock taskset -c 2,3 sh aliasing.sh VENV > aliasing.txt
VENV=$1
HERE=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d /tmp/r8-flame-al.XXXX)
run=0
for off in 0.5 2.5 4.5 6.5 8.5; do
  run=$((run + 1))
  for r in 100 99; do echo "run=$run periodic $("$VENV/bin/python" "$HERE/aliasing.py" $r 5 $off)"; done
  "$VENV/bin/py-spy" record -r 100 -f raw -o "$T/p" -- "$VENV/bin/python" "$HERE/aliasing.py" 0 5 >/dev/null 2>&1
  a=$(grep 'phase_a' "$T/p" | awk '{s+=$NF} END {print s+0}')
  all=$(awk '{s+=$NF} END {print s}' "$T/p")
  echo "run=$run pyspy rate=100 samples=$all phase_a=$a"
done
rm -rf "$T"
