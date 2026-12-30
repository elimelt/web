#!/bin/bash
# run_guest.sh BZIMAGE OUT: runs nested as process 1 of a guest with that kernel. OUT holds
# what build.sh made, with nested linked statically. The kernel needs CONFIG_BPF_EVENTS,
# FUNCTION_TRACER, DEBUG_INFO_BTF, TMPFS and an initrd.
set -eu
cd "$2"; mkdir -p root/proc root/sys
cp nested root/init; cp nested.bpf.o root/
(cd root && find . | cpio -o -H newc --quiet | gzip) > initrd.gz
timeout 90 qemu-system-x86_64 -accel tcg -cpu max -m 1500 -smp 1 -nographic -no-reboot \
  -kernel "$1" -initrd initrd.gz -append "console=ttyS0 quiet panic=-1" | tr -d '\r' | sed -n 's/.*@@//p'
