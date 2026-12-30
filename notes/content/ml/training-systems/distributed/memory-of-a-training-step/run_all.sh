#!/bin/sh
# Runs every experiment for "Memory in a Training Step".
# From this folder: sh run_all.sh
# Byte counts need no lock; the two timing scripts take the shared lock.
set -e
export OMP_NUM_THREADS=1
python3 saved_tensors.py
python3 timeline.py
python3 segments.py
python3 batches.py
python3 crossover.py
python3 placements.py
python3 cuts_by_depth.py
python3 check_what_is_saved.py
python3 what_is_saved.py > what_is_saved.txt
flock /tmp/dt-bench.lock python3 ckpt_bench.py | tee ckpt-bench.log
flock /tmp/dt-bench.lock python3 ckpt_phases.py | tee ckpt-phases.log
python3 summarize.py
