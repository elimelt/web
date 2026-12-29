#!/bin/sh
# Simulates seg.sv, then builds it twice: as written, and with 0 in place of x.
# Needs Icarus Verilog and Yosys. Transistors are Yosys's CMOS estimate.
cd "$(dirname "$0")" || exit 1
tmp=$(mktemp -d)
iverilog -g2012 -o "$tmp/seg" seg.sv seg_tb.sv && vvp "$tmp/seg"
sed "s/1'bx/1'b0/" seg.sv > "$tmp/zero.sv"
for f in seg.sv "$tmp/zero.sv"; do
  echo "== $(grep default "$f")"
  yosys -q -p "read_verilog -sv $f; proc -norom; opt -full; techmap; opt
    abc -g NAND,NOR; opt_clean; tee -o $tmp/stat stat -tech cmos"
  grep -E '_(NAND|NOR|NOT)_|transistors' "$tmp/stat"
done
rm -r "$tmp"
