#!/bin/sh
# Usage: PY=python sh passes.sh <corpus.txt> <gensim test_data dir> <out.jsonl> <dir for vectors> ["sg passes seed" ...]
# How accuracy grows with the number of passes: 100 dimensions, window 5,
# 5 negatives, three seeds. The 5-pass runs are in sweep.jsonl.
set -e
H=$(dirname "$0")
C=$1; T=$2; O=$3; D=$4; shift 4
[ $# -gt 0 ] || for seed in 1 2 3; do
  for passes in 1 2 10 20 40; do set -- "$@" "1 $passes $seed" "0 $passes $seed"; done
done
for run in "$@"; do
  read sg passes seed <<R
$run
R
  "$PY" -I "$H/train.py" "$C" "$T" "$O" $sg 100 5 5 $seed $passes "$D/sg$sg-$passes-$seed.kv"
done
