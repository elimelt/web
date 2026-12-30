#!/bin/sh
# Reproduces every number in the Context Parallelism note. Run from this
# directory. Byte counts, numerical checks and work counts need no lock; the
# timing run takes /tmp/dt-bench.lock so it never overlaps other timed runs.
set -e
export OMP_NUM_THREADS=1
mkdir -p raw
python3 -m torch.distributed.run --nproc_per_node 4 cp_measure.py --out raw/measure.json 2>&1 | grep -v socket.cpp | tee raw/measure.log
python3 cp_work.py --repo ../../../../../.. --commit dc2da9f --out raw/work.json | tee raw/work.log
python3 cp_deals.py --out raw/deals.json | tee raw/deals.log
python3 cp_figure_fixture.py --out figure-fixture.json
flock /tmp/dt-bench.lock python3 -m torch.distributed.run --nproc_per_node 4 cp_timing.py --out raw/timing.json 2>&1 | grep -v socket.cpp | tee raw/timing.log
python3 cp_summarize.py raw results.json
