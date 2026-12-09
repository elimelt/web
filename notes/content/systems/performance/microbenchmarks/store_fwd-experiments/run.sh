#!/usr/bin/env bash
# Build the latency harness and record the grid and the named scenarios.
# Each process runs REPS shuffled passes; processes alternate between two cores.
# The whole sweep (about two minutes) holds the shared bench lock once.
# Usage: ./run.sh OUTDIR [PROCS] [REPS]   (CPUS="2 3", LOCK=/tmp/locks/bench.lock)
set -euo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
out=${1:?outdir}; procs=${2:-3}; reps=${3:-7}
read -r -a cpus <<< "${CPUS:-2 3}"
mkdir -p "$out"
python3 "$here/gen_stfwd_kernels.py"
cc=${CC:-gcc}
"$cc" -O2 -mavx512f -Wall -Wextra -o "$out/stfwd_lat" "$here/stfwd_lat.c"
{ date -u +%Y-%m-%dT%H:%M:%SZ; uname -r; "$cc" --version | head -1;
  grep -m1 'model name' /proc/cpuinfo; grep -m1 microcode /proc/cpuinfo; } > "$out/machine.txt"
exec 9> "${LOCK:-/tmp/locks/bench.lock}"
flock 9
for p in $(seq 1 "$procs"); do
  cpu=${cpus[$(( (p - 1) % ${#cpus[@]} ))]}
  for mode in grid extra; do
    taskset -c "$cpu" "$out/stfwd_lat" "$mode" "$reps" "$((p * 7919))" > "$out/$mode-p$p.csv"
  done
done
