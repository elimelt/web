#!/bin/bash
# run_watch.sh OUT.jsonl: write-to-event latency on cp1 (watch cache, :6444) and its
# companion API server without the ConfigMap watch cache (:16444), 3 runs per setting.
OUT=$1; B=/home/claude/scratch/api-server-and-etcd/bin/k8sbench
for r in 1 2 3; do
  for w in 1 100 500; do $B watchlat -server https://127.0.0.1:6444 -ns wl-c-$w -watchers $w -n 200 -label "cache-r$r" >> $OUT; done
  for w in 1 100; do $B watchlat -server https://127.0.0.1:16444 -ns wl-n-$w -watchers $w -n 200 -label "etcd-r$r" >> $OUT; done
done
