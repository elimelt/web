#!/bin/sh
# Probe-count experiments (1 and 3, and the structured-key run). No timing,
# so they run on cores 0-1 at low priority. Outputs fill.csv,
# fill-7-8.csv, weak.csv, churn.csv.
set -e
B=${BIN:-.}
P="taskset -c 0,1 nice -n 10 $B/probe"
echo "scheme,lg,seed,alpha,metric,value" > fill.csv
for seed in 1 2 3 4 5; do $P fill 20 $seed >> fill.csv; done
echo "scheme,lg,seed,alpha,metric,value" > fill-7-8.csv
for seed in 1 2 3 4 5; do $P fill 20 $seed 0.875 >> fill-7-8.csv; done
echo "scheme,lg,seed,alpha,metric,value" > weak.csv
for seed in 1 2 3; do $P weak 16 $seed >> weak.csv; done
echo "scheme,lg,seed,alpha,ops_per_m,tomb_frac,miss_mean,free_mean,rebuilds" > churn.csv
for seed in 1 2 3; do
  for a in 0.5 0.8 0.9; do
    for s in lp-tomb lp-tomb-rebuild lp-shift rh sw; do
      [ "$s" = sw ] && [ "$a" = 0.9 ] && continue
      $P churn 20 $a $s $seed >> churn.csv
    done
  done
done
