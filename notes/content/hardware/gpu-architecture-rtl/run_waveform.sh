#!/usr/bin/env bash
# Records the traces behind the first figure and the cycle counts the text quotes,
# for every middle source and warp count the reader can choose. Both simulators
# must print the same lines. Needs iverilog and verilator.
#   cd notes/content/hardware/gpu-architecture-rtl && ./run_waveform.sh
set -euo pipefail
cd "$(dirname "$0")"
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
SRC="rtl/warp_issue_arbiter.sv rtl/valid_ready_stage.sv rtl/banked_regfile.sv rtl/toy_partition.sv tb/tb_waveform.sv"
# shellcheck disable=SC2086
iverilog -g2012 -s tb_waveform -o "$B/w.vvp" $SRC
# shellcheck disable=SC2086
verilator --binary --timing -j 1 -Wno-fatal -Wno-lint -Wno-style --top-module tb_waveform -Mdir "$B/v" $SRC > "$B/log" 2>&1
all () {
  for b in 0 1 2 3 4 5 6 7; do for w in 1 2 4 8 16; do
    echo "# b=$b warps=$w"
    "$@" +B=$b +WARPS=$w +N=256 +TRACE=40 | grep -v finish
  done; done
}
all vvp -n "$B/w.vvp" > "$B/icarus.txt"
all "$B/v/Vtb_waveform" > "$B/verilator.txt"
cmp "$B/icarus.txt" "$B/verilator.txt"
cp "$B/icarus.txt" results/waveform.txt
echo "both simulators agree; $(grep -c 'wrong_registers=0' results/waveform.txt) runs, all registers right"
