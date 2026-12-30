#!/bin/sh
# Runs every measurement for the composing-parallelism note, then compares it
# with planner.py and writes the browser figure's test fixtures. From notes/:
#   sh content/ml/training-systems/distributed/composing-parallelism/run_all.sh
# The 4-process runs take about a minute each on a 4-vCPU VM.
set -e
cd "$(dirname "$0")"
mkdir -p runs
LOCK=/tmp/dt-bench.lock
RUN="python3 -m torch.distributed.run --nproc_per_node 4"
export OMP_NUM_THREADS=1
python3 mesh_layout.py --out runs/mesh-layout.json > /dev/null
flock $LOCK $RUN measure_mesh.py --config tp2_fsdp2 --micro 2 --out runs/tp2_fsdp2.json
flock $LOCK $RUN measure_mesh.py --config pp2_dp2 --micro 4 --out runs/pp2_dp2.json
python3 compare.py
python3 test_planner.py
python3 divisions.py > /dev/null
python3 make_fixtures.py
