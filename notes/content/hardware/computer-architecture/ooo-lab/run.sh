#!/bin/sh
# Builds and runs every measurement in the out-of-order note, then summarizes.
#   ./run.sh [cpu] [outdir]
# cpu: an idle logical CPU to pin to (default 2). Needs about 1.1 GB of free
# memory (a 1 GiB pointer-chase buffer) and takes about 5 minutes when the
# CPU is idle. x86-64 with AVX2 only.
set -e
CPU=${1:-2}
OUT=${2:-.}
HERE=$(cd "$(dirname "$0")" && pwd)
python3 "$HERE/gen_kernels.py" > "$OUT/kernels.S"
gcc -O2 -no-pie -o "$OUT/ooo_bench" "$HERE/ooo_bench.c" "$OUT/kernels.S"
R="$OUT/results.jsonl"
: > "$R"
taskset -c "$CPU" "$OUT/ooo_bench" ilp 7 >> "$R"
taskset -c "$CPU" "$OUT/ooo_bench" latency 7 >> "$R"
for f in nop lea add vec dep load store; do
  taskset -c "$CPU" "$OUT/ooo_bench" window "$f" 7 40000 >> "$R"
done
python3 "$HERE/analyze.py" "$OUT/summary.json" "$R"
