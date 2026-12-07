#!/bin/sh
# Usage: sh sweep.sh <corpus.txt> <gensim test_data dir> <out.jsonl>
# Columns: sg dim window negative seed
set -e
C=$1; T=$2; O=$3
H=$(dirname "$0")
while read sg dim win neg seed; do
  taskset -c 0,1 nice -n 10 "$PY" -I "$H/train.py" "$C" "$T" "$O" $sg $dim $win $neg $seed
done <<CFG
1 100 5 5 1
0 100 5 5 1
1 100 5 5 2
0 100 5 5 2
1 100 5 5 3
0 100 5 5 3
1 100 2 5 1
1 100 10 5 1
1 100 2 5 2
1 100 10 5 2
1 100 2 5 3
1 100 10 5 3
CFG
