#!/usr/bin/env bash
# Reproduces every file in runs/ and then results.json and replay.json.
# Run from notes/. Needs Python 3 with torch (CPU build is enough).
# The trace runs only count events and bytes, so they run without the lock;
# the timing runs hold the shared benchmark lock, one process per rank.
set -euo pipefail
D=content/ml/training-systems/distributed/zero-and-fsdp
RUN="python3 -m torch.distributed.run --nproc_per_node 4"
export OMP_NUM_THREADS=1
mkdir -p "$D/runs"

for r in true false; do
  for p in off default explicit; do
    $RUN "$D/fsdp_trace.py" --reshard "$r" --prefetch "$p" --out "$D/runs/trace-reshard-$r-prefetch-$p.json"
  done
done
$RUN "$D/fsdp_trace.py" --prefetch explicit2 --out "$D/runs/trace-reshard-true-prefetch-explicit2.json"
$RUN "$D/fsdp_trace.py" --reshard 2 --out "$D/runs/trace-reshard-2-prefetch-default.json"
for u in root split; do
  $RUN "$D/fsdp_trace.py" --vocab 2000 --units "$u" --out "$D/runs/trace-units-$u-vocab2000.json"
done
$RUN "$D/fsdp_trace.py" --mesh hsdp --out "$D/runs/trace-hsdp.json"
$RUN "$D/fsdp_trace.py" --mp bf16 --out "$D/runs/trace-mp-bf16.json"
$RUN "$D/fsdp_trace.py" --mp bf16r --out "$D/runs/trace-mp-bf16r.json"

for s in 1 2 3; do
  for m in sync explicit explicit_async; do
    flock /tmp/dt-bench.lock $RUN "$D/fsdp_overlap.py" --mode "$m" --seed "$s" --steps 4 \
      --out "$D/runs/overlap-$m-seed$s.json"
  done
done

python3 "$D/summarize.py"
