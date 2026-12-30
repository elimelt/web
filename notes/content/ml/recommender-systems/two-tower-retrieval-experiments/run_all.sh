#!/usr/bin/env bash
# Runs the grid; skips outputs that already exist. Two workers, one BLAS thread each.
#   bash run_all.sh ratings.csv outdir EPOCHS
set -u
R=$1; OUT=$2; EP=$3; PY=${PY:-python}
H=$(dirname "$0")/twotower.py
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
mkdir -p "$OUT"
jobs0=(); jobs1=()
for s in 0 1 2; do
  jobs1+=("--mode full --batch 512 --seed $s|full-s$s")
  for b in 64 256 1024; do
    jobs0+=("--mode inbatch --batch $b --seed $s|inb$b-s$s")
    jobs0+=("--mode inbatch --batch $b --logq --seed $s|inb$b-logq-s$s")
  done
  jobs0+=("--mode inbatch --batch 256 --logq --freq stream --start 10000 --seed $s|inb256-stream-s$s")
  jobs0+=("--mode inbatch --batch 256 --logq --freq stream --seed $s|inb256-stream39-s$s")
done
run() { local core=$1; shift; for j in "$@"; do a=${j%%|*}; n=${j##*|};
  [ -f "$OUT/$n.json" ] && continue
  taskset -c "$core" nice -n 10 $PY -I "$H" "$R" $a --epochs "$EP" --out "$OUT/$n.npz" > "$OUT/$n.log" 2>&1 || echo "FAIL $n"; done; }
run 0 "${jobs0[@]}" &
run 1 "${jobs1[@]}" &
wait
