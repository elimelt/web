#!/bin/sh
# Three runs of everything, each call alone on the machine and pinned to one
# core. Appends "what run stride, seconds" to stride_times.txt.
gcc -O2 -o /tmp/exam "$(dirname "$0")/exam.c"
for r in 1 2 3; do
  # what, how many strides, then the exam program's arguments
  one() { w=$1; n=$2; shift 2; taskset -c 1 /tmp/exam "$@" | head -n "$n" | sed "s/^/$w $r /" >> stride_times.txt; }
  one double-4k 27 1024 2 0 fresh
  one double-2m 12 1024 2 0 huge
  one double-2m 6 1024 2 0 huge 4096
  one double-2m 9 1024 2 0 huge 262144
  one touched 2 1024 2 0 touched
  one pair-4k 2 1024 1 16 fresh 32768
  one pair-2m 2 1024 1 16 huge 32768
  one blips-4k 78 64 1 1 fresh 700
  one blips-2m 78 64 1 1 huge 700
done
# Stride 730 was slow in two of the three runs above. Nine more runs that reach
# it after a different number of passes: "run fromFIRST stride, seconds".
for r in 1 2 3; do for f in 700 715 728; do
  taskset -c 1 /tmp/exam 64 1 1 fresh $f | head -n $((741 - f)) | sed "s/^/$r from$f /" >> stride_730.txt
done; done
