#!/bin/bash
# Runs every experiment three times against the private control plane cp3.
# Each batch holds /tmp/k8s-bench.lock (shared with other users of the VM).
set -e
X=${X:-./ctlexp}; D=${D:-data}; mkdir -p $D
export KUBECONFIG=/opt/k8s/cluster/cp3.kubeconfig
L="flock /tmp/k8s-bench.lock"
case "$1" in
gc)
  for pods in 100 500; do for pol in Background Foreground Orphan; do
    $L bash -c "for r in 1 2 3; do $X gc -run \$r -pods $pods -policy $pol; done" >> $D/gc.jsonl
  done; done ;;
coalesce)
  $L bash -c "for r in 1 2 3; do for w in 0 1ms 10ms 100ms; do $X coalesce -run \$r -n 500 -work \$w; done; done" >> $D/coalesce.jsonl ;;
latency)
  $L bash -c "for r in 1 2 3; do $X latency -run \$r -n 500; done" >> $D/latency.jsonl ;;
conflict)
  $L bash -c "for r in 1 2 3; do for k in 1 2 4 8 16; do for m in naive retry cache; do $X conflict -run \$r -k \$k -m 50 -mode \$m; done; done; done" >> $D/conflict.jsonl ;;
gc-requests)
  # one run per policy that also counts ReplicaSet requests (gc.go counts both since this run)
  $L bash -c "for p in Background Foreground Orphan; do $X gc -run 1 -pods 100 -policy \$p; done" > $D/gc-requests.jsonl ;;
lead)
  $L python3 lead.py $X 3 >> $D/lead.jsonl ;;
esac
