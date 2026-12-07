#!/bin/sh
# Runs every experiment RUNS times on vCPUs 2 (measurer) and 3, appending
# JSON lines to results.jsonl, numbered from START. On the shared machine,
# wrap it as
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run.sh
# The committed results are two invocations: RUNS=7, then START=8 RUNS=8.
set -e
cd "$(dirname "$0")"
gcc -O2 -Wall -pthread -o coherence_lat coherence_lat.c
RUNS=${RUNS:-7}
START=${START:-1}
i=$START
while [ "$i" -lt $((START + RUNS)) ]; do
  ./coherence_lat state 2 3 1000 | sed "s/^{/{\"run\":$i,/" >> results.jsonl
  ./coherence_lat counter 2 3 20000 | sed "s/^{/{\"run\":$i,/" >> results.jsonl
  ./coherence_lat pingpong 2 3 20000 | sed "s/^{/{\"run\":$i,/" >> results.jsonl
  i=$((i + 1))
done
python3 summarize.py results.jsonl > summary.json
