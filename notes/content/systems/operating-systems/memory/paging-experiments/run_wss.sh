#!/bin/sh
# Working-set sampling runs. Each program runs unsampled 3 times (baseline
# runtime), then 3 times at each sampling interval, with and without a TLB
# flush after each clear. Program on CPU 2, sampler on CPU 3; the sweep
# holds the shared benchmark lock:
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run_wss.sh wss
set -e
out=${1:-wss}
mkdir -p "$out"
CC1=$(gcc -print-prog-name=cc1)
for rep in 1 2 3; do
  for ms in 0 10 100 1000; do
    for flush in 0 1; do
      [ "$ms" = 0 ] && [ "$flush" = 1 ] && continue
      ./wss_sample $ms 2 3 $flush -- "$CC1" -quiet -O2 onelua.i -o /dev/null \
        > "$out/cc1-$ms-f$flush-$rep.jsonl" 2> "$out/cc1-$ms-f$flush-$rep.summary.json"
      ./wss_sample $ms 2 3 $flush -- xz -6 -T1 -c py313.tar \
        > "$out/xz-$ms-f$flush-$rep.jsonl" 2> "$out/xz-$ms-f$flush-$rep.summary.json"
    done
  done
done
