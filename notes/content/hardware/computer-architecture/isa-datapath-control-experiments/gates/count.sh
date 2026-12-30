#!/bin/bash
# Gates (AND, OR, NOT) that yosys and abc need for the decoder of the nine
# lines, with its open entries left open or set to 0, and for the immediate
# unit, with RISC-V's layout or with offsets shifted left by one.
cd "$(dirname "$0")"
for f in decoder_open decoder_zero imm_riscv imm_shifted; do
  n=$(yosys -Q -T -p "read_verilog $f.v; synth -flatten; abc -g AND,OR; opt_clean; stat" | sed -n 's/.*Number of cells: *//p' | tail -1)
  echo "$f $n"
done
