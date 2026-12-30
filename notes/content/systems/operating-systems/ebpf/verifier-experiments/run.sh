#!/bin/bash
# run.sh OUT: builds everything, asks the running kernel (as root), then a 7.4 kernel in QEMU.
# KERNEL74 is a bzImage with BPF, the JIT and an initrd; TIMES in an emulator mean nothing, counts do.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$1; mkdir -p "$out/root"; cd "$out"
gcc -O2 -static -w -o root/init "$here/vload.c"
target="--target=bpf -I/usr/include/x86_64-linux-gnu"
for way in 1 2 3 4; do clang -O2 $target -DWAY=$way -c "$here/lookup.c" -o way$way.o; done
for n in 1000 10000000; do clang -O2 $target -DN=$n -c "$here/sum.c" -o sum-$n.o; done
python3 "$here/programs.py" way?.o sum-*.o
./root/init programs.bin > here.txt
cp programs.bin root/
(cd root && find . | cpio -o -H newc --quiet | gzip) > initrd.gz
timeout 300 qemu-system-x86_64 -accel tcg -cpu max -m 1500 -smp 1 -nographic -no-reboot \
  -kernel "$KERNEL74" -initrd initrd.gz -append "console=ttyS0 quiet panic=-1" | tr -d '\r' > v7.4.txt
