#!/bin/bash
# Plays the figure's kernels and COUNT random ones against the real libbpf and
# the running kernel. Needs root, clang, gcc and libbpf 1.7 installed under LIBBPF.
set -eu
cd "$(dirname "$0")"
HERE=$PWD
LIBBPF=${LIBBPF:-/usr}
W=$(mktemp -d)
clang -O2 -g -target bpf -I"$LIBBPF/include" -I/usr/include/x86_64-linux-gnu -c reader.bpf.c -o "$W/reader.bpf.o"
gcc -O2 -w -I"$LIBBPF/include" contest.c -o "$W/contest" "$LIBBPF/lib64/libbpf.a" -lelf -lz
node targets.ts "$W/t" "${1:-500}"
cd "$W/t"
gcc -w fill.c -o fill
./fill > sizes.txt
ls | sed -n 's/^\([0-9]*\)\.c$/\1/p' | xargs -P 4 -I{} clang -target bpf -g -w -c {}.c -o {}.o
for i in $(seq 0 $(($(wc -l < sizes.txt) - 1))); do echo "$i.o $i.bin"; done | "$W/contest" "$W/reader.bpf.o" > results.jsonl
node "$HERE/record.ts" "$W/t"
echo "$W"
