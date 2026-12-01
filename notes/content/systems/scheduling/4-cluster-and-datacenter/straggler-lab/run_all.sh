#!/bin/sh
# Every measurement in the note, on cores 2-3 under the shared bench lock.
# Run from notes/; pass `single` or `stream` to run one part.
set -e
D=content/systems/scheduling/4-cluster-and-datacenter/straggler-lab
# The two parts were run in separate holds of the lock (single, then stream).
if [ "$1" != stream ]; then
  rm -f $D/single.jsonl
  python3 $D/cluster.py single --reps 15 --out $D/single.jsonl
fi
if [ "$1" != single ]; then
  rm -f $D/stream.jsonl
  python3 $D/cluster.py stream --reps 3 --loads 0.5,0.85,0.95 --jobs 30 --out $D/stream.jsonl
fi
