#!/bin/bash
# all.sh: every subset of the five defences against every program
# Columns of runs.tsv: the subset as a bit mask (1 STACK, 2 FLAGS, 4 BOUNDS,
# 8 POINTER, 16 REGS), the program (0 is well behaved), the serial line.
cd "$(dirname "$0")"
job() {
  D=(STACK FLAGS BOUNDS POINTER REGS); d=""
  for i in 0 1 2 3 4; do (( $1 >> i & 1 )) && d="$d ${D[i]}"; done
  printf '%s\t%s\t%s\n' $1 $2 "$(./run.sh "$d" $2)"
}
export -f job
for m in {0..31}; do for a in {0..5}; do echo $m $a; done; done |
  xargs -P 2 -n 2 bash -c 'job $0 $1' | sort -n -k1,1 -k2,2 > runs.tsv
