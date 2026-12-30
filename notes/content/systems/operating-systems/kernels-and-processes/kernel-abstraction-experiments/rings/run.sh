#!/bin/bash
# run.sh: builds the kernel, boots it once, writes rings.tsv
cd "$(dirname "$0")"; t=$(mktemp -d)
gcc -O1 -ffreestanding -fno-pic -fcf-protection=none -fno-stack-protector -mno-red-zone \
  -mgeneral-regs-only -Wall -Wno-main -nostdlib -no-pie -Wl,-n,-T,link.ld,--build-id=none \
  -o "$t/k64" boot.S rings.c 2> "$t/log" || { cat "$t/log"; exit 1; }
objcopy -O elf32-i386 "$t/k64" "$t/k32"
timeout 30 qemu-system-x86_64 -accel tcg -m 16 -display none -no-reboot -kernel "$t/k32" \
  -serial "file:$t/out" -device isa-debug-exit,iobase=0xf4
tr -d '\r' < "$t/out" > rings.tsv
rm -r "$t"
