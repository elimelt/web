#!/bin/bash
# Runs the three timing experiments of the kubelet note against the node's kubelet and
# containerd, one exclusive lock hold per run (other experiments share the machine).
# Output is appended to data/*.jsonl; build bench/p5bench first (cd bench && go build -o p5bench .).
set -e
cd "$(dirname "$0")"
B=$PWD/bench/p5bench
D=$PWD/data
for run in 1 2 3; do
  flock /tmp/k8s-bench.lock $B pod -runs 1 -n 40 -seed $run -out $D/pod-run$run.jsonl
  sleep 20
done
for run in 1 2 3; do
  flock /tmp/k8s-bench.lock $B cri -runs 1 -n 30 -seed $run -out $D/cri-run$run.jsonl
  sleep 10
done
for run in 1 2 3; do
  flock /tmp/k8s-bench.lock $B grace -runs 1 -n 6 -seed $run -out $D/grace-run$run.jsonl
  sleep 10
done
