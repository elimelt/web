#!/usr/bin/env bash
# Runs the three modules under Icarus and Verilator: bash run.sh > results/rtl.txt
# Needs iverilog 12 and verilator 5. Counts cycles; times nothing.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

icarus() { # testbench module [M N K R]
  local p=(); [ $# -gt 2 ] && p=(-P"$1.M=$3" -P"$1.N=$4" -P"$1.K=$5" -P"$1.R=$6")
  iverilog -g2012 "${p[@]}" -s "$1" -o "$tmp/i" "$1.sv" "$2.sv"
  vvp -n "$tmp/i" | grep -v finish
}
verilate() {
  local p=(); [ $# -gt 2 ] && p=(-GM="$3" -GN="$4" -GK="$5" -GR="$6")
  rm -rf "$tmp/v"
  verilator --binary --timing -j 1 -Wno-fatal -Wno-lint --Mdir "$tmp/v" \
    "${p[@]}" --top-module "$1" "$1.sv" "$2.sv" > "$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
  "$tmp/v/V$1" | grep -v finish
}

for sim in icarus verilate; do
  echo "== $([ $sim = icarus ] && iverilog -V 2>/dev/null | head -1 || verilator --version)"
  $sim tb_lane masked_alu_lane
  $sim tb_tree reduction_tree
  $sim tb_systolic systolic_mac_cell 3 3 4 1
  $sim tb_systolic systolic_mac_cell 3 3 4 3
  $sim tb_systolic systolic_mac_cell 4 4 4 1
  $sim tb_systolic systolic_mac_cell 4 4 4 50
  $sim tb_systolic systolic_mac_cell 2 4 8 5
  $sim tb_systolic systolic_mac_cell 1 1 1 3
done
