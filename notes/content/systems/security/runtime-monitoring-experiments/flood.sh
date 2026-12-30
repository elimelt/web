#!/bin/sh
# tracefs has to be mounted for the tracepoint: run in a private mount namespace,
#   unshare -m sh flood.sh > flood.jsonl
mountpoint -q /sys/kernel/tracing || mount -t tracefs t /sys/kernel/tracing
for every in 700 1000 0; do ./flood quiet 65536 100000 $every; done
for ring in 1048576 16777216; do ./flood quiet $ring 100000 0; done
for run in 1 2 3 4 5; do
  for threads in 1 2 3; do ./flood busy 16777216 $threads 1; done
done
