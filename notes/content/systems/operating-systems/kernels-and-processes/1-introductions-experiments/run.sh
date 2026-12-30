#!/bin/bash
# run.sh OUT: sizes and boots the two kernels configs.sh configured and make built.
# Needs gcc, cpio, binutils, python3 and QEMU. No KVM: only results are read, no times.
set -eu
OUT=$1
HERE=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d)
gcc -O1 -static -Wall -Wno-unused-result -o "$W/init" "$HERE/probe.c"
mkdir "$W/dev"
(cd "$W" && printf 'init\ndev\n' | cpio -o -H newc --quiet > root.cpio)
for k in k-on k-off; do
  echo "== $k"
  python3 "$HERE/codesize.py" "$OUT/$k/vmlinux"
  stat -c 'bzImage %s' "$OUT/$k/arch/x86/boot/bzImage"
  timeout 50 qemu-system-x86_64 -m 256 -smp 1 -nographic -no-reboot -cpu qemu64 \
    -kernel "$OUT/$k/arch/x86/boot/bzImage" -initrd "$W/root.cpio" \
    -append 'console=ttyS0 quiet panic=-1 reboot=t' < /dev/null | tr -d '\r' | grep -oE '(---- [0-9].*|(become|then|write|run) .*)'
done
rm "$W/init" "$W/root.cpio"
rmdir "$W/dev" "$W"
