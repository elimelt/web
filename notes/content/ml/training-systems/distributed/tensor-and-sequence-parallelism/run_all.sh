#!/bin/sh
# Every measurement for the note; from notes/:
#   sh content/ml/training-systems/distributed/tensor-and-sequence-parallelism/run_all.sh
# Byte counts and numerical checks only, no timings, so no lock is needed.
set -e
D=content/ml/training-systems/distributed/tensor-and-sequence-parallelism
R=$D/raw
mkdir -p $R
export OMP_NUM_THREADS=1
run() { python3 -m torch.distributed.run --nproc_per_node "$@" 2>&1 | grep -v 'socket.cpp' ; }
for t in 2 4; do
  for seed in 0 1 2; do
    run $t $D/tp_check.py --kv 4 --seed $seed --out $R/tp-t$t-kv4-seed$seed.json
  done
  run $t $D/tp_check.py --kv 4 --dtype float32 --out $R/tp-t$t-kv4-float32.json
  run $t $D/dtensor_check.py --out $R/dtensor-t$t.json
done
run 4 $D/tp_check.py --kv 2 --out $R/tp-t4-kv2-seed0.json
run 4 $D/rng_check.py --out $R/rng-t4.json
python3 $D/ratio.py > $R/ratio.json
python3 $D/summarize.py
