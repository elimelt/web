#!/bin/sh
# Untimed runs (numerical checks, byte counts, short training runs). From notes/:
#   sh content/ml/training-systems/distributed/data-parallelism/run_counts.sh
set -e
D=content/ml/training-systems/distributed/data-parallelism
R=$D/runs
mkdir -p $R
export OMP_NUM_THREADS=1
RUN="python3 -m torch.distributed.run --nproc_per_node 4"
$RUN $D/equivalence.py --out $R/equivalence.json
$RUN $D/accum_bytes.py --out $R/accum.json
for seed in 1 2 3; do
  for hook in allreduce fp16 bf16 psgd1 psgd4 psgd1_noef; do
    $RUN $D/compress_train.py --hook $hook --seed $seed --out $R/train-$hook-s$seed.json
  done
done
