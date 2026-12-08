#!/bin/sh
# Reproduces runs-n4.jsonl, runs-n16.jsonl and summary.json. Run from this
# directory with a Python that has numpy and scikit-learn: PY=python3 ./run_all.sh
# On the shared machine the runs hold a lock and use cores 2 and 3 only.
set -e
PY=${PY:-python3}
B="flock /tmp/locks/bench.lock taskset -c 2,3"
export OMP_NUM_THREADS=1
: > runs-n4.jsonl
for sc in jitter transient persistent; do
  $B sh -c "for seed in 1 2 3; do
    $PY ps_bench.py --mode bsp --scenario $sc --seed \$seed
    $PY ps_bench.py --mode ssp --s 1 --scenario $sc --seed \$seed
    $PY ps_bench.py --mode ssp --s 3 --scenario $sc --seed \$seed
    $PY ps_bench.py --mode async --scenario $sc --seed \$seed
  done" >> runs-n4.jsonl
done
: > runs-n16.jsonl
for sc in jitter transient; do
  $B sh -c "for seed in 1 2 3; do
    for m in 'bsp' 'ssp --s 1' 'ssp --s 3' 'async'; do
      $PY ps_bench.py --mode \$m --n 16 --total 2400 --eval-every 160 --scenario $sc --seed \$seed
    done
  done" >> runs-n16.jsonl
done
$PY sim_ref.py --check runs-n4.jsonl runs-n16.jsonl > sim-check.json
$PY summarize.py runs-n4.jsonl runs-n16.jsonl > summary.json
