#!/bin/sh
# Not run yet: needs the machine to itself. When does the woken task finish its
# 0.5 ms of work, for each slice it may ask for? The simulation says 1.56 ms on
# average for slices below the work and for long ones, and 1.05 ms at 0.6 ms,
# for this task, which reads its own CPU clock all the time.
cd "$(dirname "$0")"
cc -O2 -Wall -pthread schedlab.c -o schedlab
for r in 1 2 3; do
  for s in 100 300 500 600 800 1000 2100 8000; do
    ./schedlab slicelat 3 2 $s 10000 500 20 /dev/null
  done
done > finish.log
