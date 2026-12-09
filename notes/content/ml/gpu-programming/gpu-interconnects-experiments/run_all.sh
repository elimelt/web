#!/bin/sh
# Paced runs: N = 2, 4, 8 ranks, egress 100 MB/s per rank, 3 launches each.
# Unpaced control: N = 8, 3 launches. One launch takes 5 to 30 s, so the whole
# sweep runs under one hold of the shared benchmark lock, on cores 2 and 3
# only. Launches whose CSV already exists are skipped.
set -e
cd "$(dirname "$0")"
mkdir -p raw
sweep() {
  for l in 0 1 2; do
    for n in 2 4 8; do
      [ -s raw/paced-n$n-l$l.csv ] || taskset -c 2,3 python3 collective_bench.py --n $n --rate 100e6 --runs 5 --warmup 2 --launch $l --out raw/paced-n$n-l$l.csv
    done
    [ -s raw/unpaced-n8-l$l.csv ] || taskset -c 2,3 python3 collective_bench.py --n 8 --rate 0 --runs 5 --warmup 2 --launch $l --out raw/unpaced-n8-l$l.csv
  done
}
if [ -z "$IN_LOCK" ]; then
  IN_LOCK=1 exec flock /tmp/locks/bench.lock sh "$0"
fi
sweep
python3 summarize.py
