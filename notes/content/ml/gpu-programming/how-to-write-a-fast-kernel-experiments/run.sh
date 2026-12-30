#!/usr/bin/env bash
# Compiles transpose.cu for an H100 (nothing is run on a GPU), then runs the same
# source on a CPU and counts sectors and passes. About a minute and 1 GB.
#   NVCC=/path/to/nvcc ./run.sh
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sed 's/tile\[32\]\[33\]/tile[32][32]/' transpose.cu > "$tmp/width_32.cu"

if [ -n "${NVCC:-}" ]; then
  {
    "$NVCC" --version | grep release
    for f in transpose.cu "$tmp/width_32.cu"; do
      "$NVCC" -arch=sm_90 -c "$f" -o "$tmp/out.o" && echo "$(basename "$f"): compiles for sm_90"
    done
  } | tee results/nvcc.txt
fi

g++ -O2 -o "$tmp/run" run_on_cpu.cpp
g++ -O2 -DONLY_TILED -DSOURCE="\"$tmp/width_32.cu\"" -I. -o "$tmp/run32" run_on_cpu.cpp 2> /dev/null
{ "$tmp/run" 8192; echo; "$tmp/run32" 8192; } | tee results/counts.txt
