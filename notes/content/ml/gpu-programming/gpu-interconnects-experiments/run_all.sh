#!/bin/sh
# Paced runs: N = 2, 4, 8 ranks, egress 100 MB/s per rank, 3 launches each.
# Unpaced control: N = 8, 3 launches. Each launch holds the shared benchmark
# lock and runs on cores 2 and 3 only.
set -e
cd "$(dirname "$0")"
mkdir -p raw
for l in 0 1 2; do
  for n in 2 4 8; do
    flock /tmp/locks/bench.lock taskset -c 2,3 python3 collective_bench.py --n $n --rate 100e6 --runs 5 --warmup 2 --launch $l --out raw/paced-n$n-l$l.csv
  done
  flock /tmp/locks/bench.lock taskset -c 2,3 python3 collective_bench.py --n 8 --rate 0 --runs 5 --warmup 2 --launch $l --out raw/unpaced-n8-l$l.csv
done
python3 summarize.py
