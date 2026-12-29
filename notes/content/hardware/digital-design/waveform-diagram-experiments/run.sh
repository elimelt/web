#!/bin/sh
# Remakes the three logs that the page's figures are tested against.
# Icarus Verilog 12.0.
set -e
cd "$(dirname "$0")"
t=$(mktemp -d)
for b in mux changes; do
    iverilog -g2012 -o "$t/$b" mux.sv ${b}_tb.sv
    vvp "$t/$b" > $b.txt
done
iverilog -g2012 -o "$t/delays" delays_tb.sv
vvp "$t/delays" | sort > delays.txt
rm -r "$t"
