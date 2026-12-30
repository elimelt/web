#!/bin/sh
# Compiles NCCL's own tuning.cc (v2.28.9-1) for the CPU, with stubs.h in place of
# the rest of the library, and writes what it estimates to tuner.json.
#   sh run.sh <empty work directory>
set -e
here=$(cd "$(dirname "$0")" && pwd)
work=${1:?a work directory}
src=https://raw.githubusercontent.com/NVIDIA/nccl/v2.28.9-1/src
mkdir -p "$work"
curl -sfL "$src/graph/tuning.cc" -o "$work/tuning.cc"
curl -sfL "$src/include/plugin/tuner/tuner_v5.h" -o "$work/tuner_v5.h"
for h in core.h device.h comm.h topo.h nccl_tuner.h; do echo '#include "stubs.h"' > "$work/$h"; done
g++ -std=c++14 -O1 -w -I "$work" -I "$here" "$here/main.cc" -o "$work/tuner"
"$work/tuner" > "$here/tuner.json"
