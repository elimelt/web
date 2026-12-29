#!/bin/sh
# Reproduces every number on the caches and virtual memory page.
# Needs gcc, Valgrind (lackey, cachegrind), gzip and Python 3. Run from this
# directory; outputs go to ./out. Timing runs should be pinned to an idle core.
set -e
CORE=${CORE:-2}
mkdir -p out bin
gcc -O2 -Wall -o bin/cache_chase cache_chase.c -lm
gcc -O2 -Wall -o bin/transpose transpose.c
gcc -O2 -Wall -o bin/transpose_bench transpose_bench.c
gcc -O2 -Wall -o bin/row_sweep row_sweep.c
gcc -O2 -Wall -o bin/transpose_tiled transpose_tiled.c && bin/transpose_tiled

# 1. Latency: working-set sweep, conflict strides, AMAT mix, transpose timing.
taskset -c $CORE bin/cache_chase ws 5 > out/ws.jsonl  # the published sweep ran on cores 2,3
taskset -c $CORE bin/cache_chase stride 5 > out/stride.jsonl
taskset -c $CORE bin/cache_chase amat 5 > out/amat.jsonl
: > out/transpose.jsonl
for np in "64 64" "64 65" "256 256" "256 257" "256 264" "1024 1024" "1024 1032"; do
  taskset -c $CORE bin/transpose_bench $np 5 >> out/transpose.jsonl
done

# 2. Traces. gzip input: the first 128 KiB of the OS benchmark notes.
cat ../../../systems/performance/microbenchmarks/*.md* | head -c 131072 > out/gzin.txt
for p in "64 64" "64 65" "256 256" "256 264"; do
  set -- $p
  valgrind --tool=lackey --trace-mem=yes --log-file=out/t$1_$2.txt bin/transpose $1 $2
  python3 lackey2bin.py out/t$1_$2.txt out/t$1_$2_all
  python3 lackey2bin.py out/t$1_$2.txt out/t$1_$2_kern --between 10c014  # marker's address, printed by transpose
  rm out/t$1_$2.txt
done
valgrind --tool=lackey --trace-mem=yes --log-file=out/gzip.txt gzip -6 -c out/gzin.txt > /dev/null
python3 lackey2bin.py out/gzip.txt out/gzip && rm out/gzip.txt

# 3. Three-C classification, and Cachegrind on the same programs.
: > out/py3c.jsonl; : > out/cachegrind.txt
for cfg in "8192 4 64" "32768 1 64" "32768 8 64" "49152 12 64"; do
  for t in t64_64_all t64_65_all t256_256_all t256_264_all t64_64_kern t64_65_kern t256_256_kern t256_264_kern gzip; do
    python3 sim3c.py out/$t $cfg lru >> out/py3c.jsonl
  done
  set -- $cfg
  for prog in "t64_64:bin/transpose 64 64" "t64_65:bin/transpose 64 65" "t256_256:bin/transpose 256 256" "t256_264:bin/transpose 256 264" "gzip:gzip -6 -c out/gzin.txt"; do
    name=${prog%%:*}; cmd=${prog#*:}
    valgrind --tool=cachegrind --cache-sim=yes --D1=$1,$2,$3 --LL=2097152,16,64 --cachegrind-out-file=/dev/null $cmd 2> out/cg.err > /dev/null
    echo "$name $1,$2,$3 $(grep 'D refs:' out/cg.err | awk '{print $4}' | tr -d ,) $(grep 'D1  misses:' out/cg.err | awk '{print $4}' | tr -d ,)" >> out/cachegrind.txt
  done
done

# 4. Summary, and the figure's test fixture.
python3 analyze.py out > results.json
python3 make_fixture.py ../../../../quartz-site/plugins/mdx/test/cache-3c.fixture.json

# 5. The row length figure: counted misses, timed sizes (published from a
# second machine, see out/transpose-sweep-machine.txt), and the rule.
bin/row_sweep 64 640 1 > out/row_sweep.txt
# Where capacity runs out, 1,023 beside 1,024, a padded row, and tiles.
{ echo "plain"; bin/row_sweep 680 685 1; bin/row_sweep 1023 1024 1
  echo "256 x 256, rows of 257"; bin/row_sweep 256 256 1 257
  echo "8 x 8 tiles"
  for n in 224 256 1000 1024; do bin/row_sweep $n $n 8; done
} > out/row_checks.txt
: > out/transpose-sweep.jsonl
for n in $(seq 200 300) $(seq 1000 2 1050) 1023 1025; do
  taskset -c $CORE bin/transpose_bench $n $n 3 >> out/transpose-sweep.jsonl
done
python3 row_rule.py
gcc -O2 -Wall -o bin/replacement replacement.c && bin/replacement > out/replacement.txt
python3 make_row_figure.py > ../../../../src/figures/hardware/computer-architecture/caches-virtual-memory/row-length/data.json
