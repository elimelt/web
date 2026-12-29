#!/bin/bash
# Compiles everything into the directory given (default /tmp/skip).
set -e; here=$(cd $(dirname $0) && pwd); out=${1:-/tmp/skip}; mkdir -p $out
for f in $here/*.bpf.c; do clang -O2 -g -Wall -target bpf -I/usr/include/$(uname -m)-linux-gnu -c $f -o $out/$(basename $f .c).o; done
${BPFTOOL:-$(ls /usr/lib/linux-tools/*/bpftool | head -1)} gen skeleton $out/drop.bpf.o name drop_bpf > $out/drop.skel.h
for f in $here/*.c; do case $f in *.bpf.c) ;; *) gcc -O2 -I$out -Wall -Wno-misleading-indentation -o $out/$(basename $f .c) $f -lbpf -lpthread;; esac; done
