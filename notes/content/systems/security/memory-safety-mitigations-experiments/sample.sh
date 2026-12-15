#!/bin/sh
# 20,000 executions of each probe; one line of hex addresses per execution.
for b in probe_pie probe_nopie; do
  : > samples_$b.txt
  i=0; while [ $i -lt 20000 ]; do ./$b >> samples_$b.txt; i=$((i+1)); done
done
