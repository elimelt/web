#!/bin/sh
# run74.sh KERNEL PROGRAMS OUTPUT [CPU]: load the programs on another kernel, in QEMU without KVM.
# KERNEL is a bzImage with BPF, the JIT, a serial console and an initrd.
set -eu
dir=$(mktemp -d)
gcc -O2 -static -o "$dir/init" "$(dirname "$0")/rawjit.c"
cp "$2" "$dir/programs.bin"
(cd "$dir" && printf 'init\nprograms.bin\n' | cpio -o -H newc 2>/dev/null) | gzip > "$dir/initrd.gz"
timeout 90 qemu-system-x86_64 -accel tcg -cpu "${4:-max}" -m 1500 -nographic -no-reboot \
	-kernel "$1" -initrd "$dir/initrd.gz" -append "console=ttyS0 quiet panic=-1" |
	tr -d '\r' > "$3"
rm -r "$dir"
