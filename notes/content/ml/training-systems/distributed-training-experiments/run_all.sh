#!/bin/sh
# Reproduces every CSV in this directory and summary.json. Run from this
# directory: ./run_all.sh. On the shared machine the timing runs hold a lock
# and use cores 2 and 3 only.
set -e
SIZES=4096,16384,65536,262144,1048576,4194304,16777216,67108864
B="flock /tmp/locks/bench.lock taskset -c 2,3"
$B sh -c "for n in 2 3 4; do python3 allreduce_bench.py --n \$n --rate 125e6 --sizes $SIZES --runs 7 --warmup 2 --out ring-ps-n\$n.csv; done
  python3 allreduce_bench.py --n 4 --rate 0 --sizes $SIZES --runs 7 --warmup 2 --out ring-ps-n4-unpaced.csv"
$B sh -c "for n in 5 6; do python3 allreduce_bench.py --n \$n --rate 125e6 --sizes $SIZES --runs 7 --warmup 2 --out ring-ps-n\$n.csv; done"
python3 summarize.py ring-ps-n*.csv > summary.json
