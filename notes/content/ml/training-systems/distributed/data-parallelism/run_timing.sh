#!/bin/sh
# Timed runs, each launch under the shared benchmark lock. From notes/:
#   sh content/ml/training-systems/distributed/data-parallelism/run_timing.sh
set -e
D=content/ml/training-systems/distributed/data-parallelism
R=$D/runs
mkdir -p $R
export OMP_NUM_THREADS=1
RUN="flock /tmp/dt-bench.lock python3 -m torch.distributed.run --nproc_per_node 4"
$RUN $D/allreduce_sweep.py --out $R/sweep.json
for seed in 1 2 3; do
  $RUN $D/bucket_timing.py --seed $seed --out $R/timing-s$seed.json
done
$RUN $D/find_unused_cost.py --out $R/find_unused.json
gzip -f -9 $R/timing-s*.r*.json
