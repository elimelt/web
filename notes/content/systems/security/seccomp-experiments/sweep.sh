#!/bin/sh
# Five interleaved rounds of every configuration; one JSON object per line.
set -e
out=${1:-results.jsonl}
: > "$out"
for run in 1 2 3 4 5; do
  for a in "none 3000000" "none_arg 3000000" \
           "linear 0 3000000" "linear 16 3000000" "linear 256 3000000" "linear 1024 3000000" \
           "linear_nc 0 3000000" "linear_nc 4 3000000" "linear_nc 16 3000000" "linear_nc 64 3000000" "linear_nc 256 2000000" "linear_nc 1024 1000000" "linear_nc 4000 500000" \
           "stack 1 3000000" "stack 8 3000000" "stack 32 3000000" \
           "stack_nc 1 3000000" "stack_nc 2 3000000" "stack_nc 4 3000000" "stack_nc 8 3000000" "stack_nc 16 2000000" "stack_nc 32 1000000" \
           "docker 1 3000000" "docker 2 3000000" "docker_arg 1 3000000" "docker_arg 2 3000000" \
           "notif 50000" "notif_same 200000" "notif_sync 200000" "ptrace 50000"; do
    ./bench $a | sed "s/}$/,\"run\":$run}/" >> "$out"
  done
done
