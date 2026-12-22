#!/bin/sh
# Regenerates umalloc-heap.fixture.json: fetches xv6's user/umalloc.c,
# compiles it into umalloc-heap.harness.c with stub headers and a stub sbrk,
# and records the results of 300 random malloc/free sequences.
set -e
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d)
mkdir -p "$dir/kernel" "$dir/user"
curl -sSf -o "$dir/umalloc.c" https://raw.githubusercontent.com/mit-pdos/xv6-riscv/riscv/user/umalloc.c
printf 'typedef unsigned int uint;\n' > "$dir/kernel/types.h"
: > "$dir/kernel/stat.h"
: > "$dir/kernel/param.h"
printf 'char *xv6_sbrk(int);\n#define sbrk xv6_sbrk\n#define SBRK_ERROR ((char *)-1)\n' > "$dir/user/user.h"
cp "$here/umalloc-heap.harness.c" "$dir/harness.c"
cc -O1 -I"$dir" -o "$dir/harness" "$dir/harness.c"
"$dir/harness" > "$here/umalloc-heap.fixture.json"
rm -rf "$dir"
