#!/bin/sh
# ./run_sums.sh > sums.txt
cd "$(dirname "$0")" || exit 1
out=$(mktemp)
gcc --version | head -1
clang --version | head -1
for cc in gcc clang; do
  for flags in "-O3" "-O3 -ffast-math"; do
    $cc $flags sums.c -o "$out" -lm 2>/dev/null
    echo "== $cc $flags"
    "$out"
  done
done
rm -f "$out"
