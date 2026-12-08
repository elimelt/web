#!/bin/sh
# Usage: sh run_bench.sh SEED   (from this directory, after sh get_tables.sh)
# Build:  gcc -O2 -march=x86-64-v2 -Wall -o lpm_bench lpm_bench.c
# Each line of output is one structure; see lpm_bench.c for the fields.
set -e
seed=$1
mkdir -p raw
for n in 1000 10000 100000 0; do
  ./lpm_bench "$seed" "$n" routed 5 < table2014.txt >> "raw/bench-2014-seed$seed.jsonl"
done
./lpm_bench "$seed" 0 uniform 5 < table2014.txt >> "raw/bench-2014-seed$seed.jsonl"
./lpm_bench "$seed" 0 routed 5 < table2008.txt >> "raw/bench-2008-seed$seed.jsonl"
