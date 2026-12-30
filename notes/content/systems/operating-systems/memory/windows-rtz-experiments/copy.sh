#!/bin/sh
# What gcc makes of a plain struct copy, with and without the kernel's flags.
cd "$(dirname "$0")"
asm() { gcc -O2 "$@" -masm=intel -S -o - copy.c | grep -P '^\tmov' | sed 's/\t/ /g; s/^ //; s/[A-Z]*WORD PTR //; s/ \+/ /g'; }
gcc --version | head -1
echo "-O2"
asm
echo "-O2 -mno-sse -mno-mmx"
asm -mno-sse -mno-mmx
