#!/bin/bash
# Runs every experiment in sequence. Output: out/*.txt raw samples, results.log summaries.
set -u
cd "$(dirname "$0")"; mkdir -p out
L=results.log; : > $L
uname -r >> $L; nproc >> $L; grep -m1 "model name" /proc/cpuinfo >> $L
for r in 1 2 3; do
  ./schedlab slicelat 3 0 0 10000 500 10 out/lat-h0-def-r$r.txt >> $L
  for s in 0 100 500 1000 2100 8000; do
    ./schedlab slicelat 3 2 $s 10000 500 20 out/lat-h2-s$s-w500-r$r.txt >> $L
  done
  for w in 50 2000; do
    ./schedlab slicelat 3 2 100 10000 $w 20 out/lat-h2-s100-w$w-r$r.txt >> $L
    ./schedlab slicelat 3 2 0 10000 $w 20 out/lat-h2-s0-w$w-r$r.txt >> $L
  done
done
for r in 1 2 3; do
  ./schedlab share 3 100 0 10 >> $L
  ./schedlab share 3 100 20000 10 >> $L
done
for r in 1 2 3; do
  ./schedlab bwlat 100000 -1 3 10000 1000 30 out/bw-none-r$r.txt >> $L
  ./schedlab bwlat 100000 200000 3 10000 1000 30 out/bw-p100-r$r.txt >> $L
  ./schedlab bwlat 10000 20000 3 10000 1000 30 out/bw-p10-r$r.txt >> $L
done
echo 950000 > /proc/sys/kernel/sched_rt_runtime_us
for r in 1 2; do ./schedlab dlserver 3 12 out/dl-rt950-r$r.txt; echo "dlserver rt950 r$r done" >> $L; done
echo -1 > /proc/sys/kernel/sched_rt_runtime_us
for r in 1 2; do ./schedlab dlserver 3 12 out/dl-rtoff-r$r.txt; echo "dlserver rtoff r$r done" >> $L; done
echo 950000 > /proc/sys/kernel/sched_rt_runtime_us
for r in $(seq 10); do ./schedlab spread 8 4 2 >> $L; ./schedlab spread 4 4 2 >> $L; done
echo DONE >> $L
