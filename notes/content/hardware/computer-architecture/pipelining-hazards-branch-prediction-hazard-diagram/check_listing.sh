#!/bin/sh
# Compiles sum() as the note says and checks that clang still prints the loop in
# the printed order: lw, addi, add, bne. Needs clang with the RISC-V target.
cd "$(dirname "$0")" || exit 1
got=$(clang --target=riscv32 -march=rv32i -mabi=ilp32 -O2 -S -o - ../isa-datapath-control-experiments/figure/sum.c |
  sed -n '/^\.LBB0_2:/,/bne/p' | sed 1d | tr -s '\t ' ' ' | sed 's/^ //; s/\.LBB0_2/loop/')
want='lw a3, 0(a0)
addi a0, a0, 4
add a2, a3, a2
bne a0, a1, loop'
[ "$got" = "$want" ] && echo ok || { echo "$got"; exit 1; }
