#!/bin/bash
# build.sh BZIMAGE DIR: makes DIR with everything run.sh needs. BZIMAGE is Linux 7.4 built with kernel.config.
# Needs gcc, nasm, cpio, a static busybox, and qemu-system-x86_64 (8.2 here).
set -eu
here=$(cd "$(dirname "$0")" && pwd); src=$here/..; mkdir -p "$2"; cp "$1" "$2/bzImage"; cd "$2"
rm -rf outer inner; mkdir -p {outer,inner}/{bin,proc,sys,dev,tmp} outer/usr/share/qemu
for d in outer inner; do
  cp "$(command -v busybox)" $d/bin/busybox
  for a in $(busybox --list); do [ "$a" = busybox ] || ln -sf busybox $d/bin/$a; done
done
gcc -O1 -static -o hyp "$src/hyp.c"; gcc -O1 -static -o inner/bin/mark "$src/mark.c"
gcc -O1 -static -pthread -o inner/bin/feat "$src/feat.c"; cp hyp outer/bin/; cp hyp inner/bin/
for g in guest many-cpuid many-out; do nasm -f bin -o $g.bin "$src/$g.asm"; cp $g.bin outer/; cp $g.bin inner/; done
cp "$here/inner-init" inner/init; chmod +x inner/init
(cd inner; find . | cpio -o -H newc --quiet) > outer/inner.cpio
qemu=$(command -v qemu-system-x86_64); cp "$qemu" outer/bin/
ldd "$qemu" | grep -o '/[^ ]*' | while read -r f; do mkdir -p "outer$(dirname "$f")"; cp -L "$f" "outer$f"; done
cp /usr/share/seabios/bios-256k.bin /usr/share/qemu/{linuxboot_dma,linuxboot,kvmvapic}.bin outer/usr/share/qemu/
cp bzImage outer/; cp "$here"/jobs/*.sh outer/; cp "$here/outer-init" outer/init; chmod +x outer/init
(cd outer; find . | cpio -o -H newc --quiet | gzip -1) > outer.cpio.gz
