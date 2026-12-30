#!/bin/bash
# run.sh "DEFENCES" PROGRAM: build that kernel, boot it, print its serial line
#   ./run.sh "STACK FLAGS BOUNDS POINTER REGS" 2
cd "$(dirname "$0")"; t=$(mktemp -d)
d=""; for x in $1; do d="$d -D$x"; done
gcc $d -DATTACK=$2 -c kernel.S -o $t/k.o &&
  ld -n -T link.ld -o $t/k64 $t/k.o 2>/dev/null &&
  objcopy -O elf32-i386 $t/k64 $t/k32
timeout 10 qemu-system-x86_64 -accel tcg -m 16 -display none -no-reboot \
  -kernel $t/k32 -serial file:$t/out \
  -device isa-debug-exit,iobase=0xf4 >/dev/null 2>$t/err
echo "$(tr -d '\0' < $t/out | cat -v)$(head -c 200 $t/err)"; rm -r $t
