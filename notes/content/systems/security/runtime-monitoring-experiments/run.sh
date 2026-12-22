#!/bin/sh
# 5 runs of each condition; one JSON object per line in results.jsonl
set -e
: > results.jsonl
for r in 1 2 3 4 5; do
  for m in clean race fault; do
    ./race $m fast 100000 /tmp/one.json && cat /tmp/one.json >> results.jsonl
  done
done
./race fault sleep 10 /tmp/one.json > sleepable-load.txt 2>&1 || true
