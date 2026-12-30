#!/bin/bash
# guest.sh KERNEL: runs kernel.c as the first process of a guest in which
# one executed instruction takes one nanosecond.
set -e
T=$(mktemp -d); mkdir -p $T/{proc,sys,dev}
cp kernel $T/init; cp every-static $T/every; cp every10 empty.bpf.o stack.bpf.o kernel.bpf.o $T/
(cd $T && find . | cpio -o -H newc --quiet) > $T.cpio
timeout 100 qemu-system-x86_64 -accel tcg -icount shift=0,sleep=off -cpu max -m 1500 -smp 1 -nographic -no-reboot \
  -kernel "$1" -initrd $T.cpio -append "console=ttyS0 quiet panic=-1 nokaslr" | tr -d '\r' > guest.raw
sed -n '/^@@/,/^@@/p' guest.raw | grep '^{' > guest.jsonl
rm -r $T $T.cpio
