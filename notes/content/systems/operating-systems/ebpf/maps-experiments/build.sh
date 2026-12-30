#!/bin/bash
# build.sh OUT: compiles every experiment into OUT. LIBBPF is a directory with libbpf.a, INC one with bpf/*.h.
set -eu
here=$(cd "$(dirname "$0")" && pwd); mkdir -p "$1"; cd "$1"
inc="-I${INC:-/usr/include} -I/usr/include/$(uname -m)-linux-gnu"
for f in "$here"/{calls,pointer,nested,wakes,send,mapbench}.bpf.c; do
  n=$(basename "$f" .bpf.c)
  clang -O2 -g --target=bpf -Wall $inc -c "$f" -o "$n.bpf.o"
  gcc -O2 -Wall $inc "$here/$n.c" ${LIBBPF:-/usr/lib/$(uname -m)-linux-gnu}/libbpf.a -lelf -lz -lpthread -o "$n"
done
