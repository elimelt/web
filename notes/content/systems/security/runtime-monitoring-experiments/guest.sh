#!/bin/bash
# guest.sh BZIMAGE LIBBPF_DIR: builds the experiment and runs it as init of a
# throwaway virtual machine. Prints one JSON object per line.
#
# BZIMAGE is Linux 7.4 built from kernel.config:
#   make KCONFIG_ALLCONFIG=kernel.config allnoconfig bzImage
# LIBBPF_DIR holds libbpf.a and usr/include/bpf from the same source tree.
set -e
here=$(cd "$(dirname "$0")" && pwd); root=$(mktemp -d); out=$(mktemp)
clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -I"$2/usr/include" -I/usr/include/x86_64-linux-gnu -c "$here/sensors.bpf.c" -o "$root/sensors.bpf.o"
gcc -O2 -static -I"$2/usr/include" "$here/ways.c" "$2/libbpf.a" -lelf -lz -lzstd -lpthread -o "$root/init"
mkdir -p "$root/dev"; mknod "$root/dev/console" c 5 1
(cd "$root"; find . | cpio -o -H newc --quiet | gzip -1) > "$out"
timeout 400 qemu-system-x86_64 -accel tcg,thread=multi -cpu max -m 1024 -smp 2,sockets=2,cores=1 -nographic -no-reboot \
  -kernel "$1" -initrd "$out" -append "console=ttyS0 loglevel=1 panic=-1 lsm=bpf" | tr -d '\r' | grep -a '^{'
rm -r "$root" "$out"
