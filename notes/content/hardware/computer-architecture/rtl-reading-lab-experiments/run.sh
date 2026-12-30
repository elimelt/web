#!/bin/bash
# Everything the page says it checked. Needs python3 and verilator; about a minute.
#   ./run.sh DIR     DIR keeps the pinned sources and the builds
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
src=$(mkdir -p "$1" && cd "$1" && pwd)
python3 "$here/excerpts.py" fetch "$src"
python3 "$here/excerpts.py" check "$src"

build() { # name, files...
  local name=$1; shift
  verilator --binary -j 1 -Wno-fatal -Wno-lint --timing --top-module tb \
    --Mdir "$src/build-$name" "$@" "$here/bench/$name.sv" > "$src/$name.log" 2>&1
  "$src/build-$name/Vtb" | grep -v '^- '
}
build tb_less "$src"/ibex/rtl/ibex_pkg.sv "$src"/ibex/rtl/ibex_alu.sv "$src"/serv/rtl/serv_alu.v \
  | tee "$here/bench/less.txt"
inc=$src/cva6/core/include
build tb_bht "$inc"/config_pkg.sv "$inc"/cv64a6_imafdc_sv39_config_pkg.sv "$inc"/riscv_pkg.sv \
  "$inc"/ariane_pkg.sv "$src"/cva6/core/frontend/bht.sv > "$here/bench/bht.txt"
echo "bench/bht.txt: $(wc -l < "$here/bench/bht.txt") trips"

if command -v yosys > /dev/null; then # how small is SERV's ALU?
  yosys -p "read_verilog -sv $src/serv/rtl/serv_alu.v; hierarchy -top serv_alu; proc; opt; techmap; opt; abc -lut 4; opt_clean; stat" \
    | grep -E 'DFF|lut' | tail -3 | tee "$here/bench/serv-cells.txt"
fi
