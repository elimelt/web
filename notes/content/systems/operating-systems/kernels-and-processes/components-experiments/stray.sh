#!/bin/sh
# Builds the module and boots the three stray writes in QEMU: stray.sh KERNEL_TREE
# The tree is a built Linux 7.4 with CONFIG_MODULES=y and no IOMMU support.
set -e
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
mkdir -p "$work/mod" "$work/root/proc" "$work/root/sys" "$work/root/dev"
cp "$here/mod/stray.c" "$work/mod/"
echo 'obj-m := stray.o' > "$work/mod/Makefile"
make -C "$1" M="$work/mod" modules
cp "$work/mod/stray.ko" "$work/root/"
gcc -O1 -static -o "$work/root/init" "$here/stray.c"
(cd "$work/root" && find . | cpio -o -H newc --quiet) > "$work/initrd.cpio"
qemu-system-x86_64 -accel tcg -cpu max -m 200 -nographic -no-reboot \
  -kernel "$1/arch/x86/boot/bzImage" -initrd "$work/initrd.cpio" \
  -append "console=ttyS0 panic=-1" -device edu,addr=4
