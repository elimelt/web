#!/bin/bash
# run_etcd.sh OUT.jsonl: etcd put latency/throughput on a fresh single-member etcd 3.7.3
# (port 2399, data on the root ext4 disk), with fsync and with --unsafe-no-fsync.
set -e
OUT=$1; B=/home/claude/scratch/api-server-and-etcd/bin/etcdbench; D=/var/lib/k8s-cp2/etcdbench
start() { rm -rf $D; mkdir -p $D; /opt/k8s/bin/etcd --name b --data-dir $D/data --listen-client-urls http://127.0.0.1:2399 \
  --advertise-client-urls http://127.0.0.1:2399 --listen-peer-urls http://127.0.0.1:2400 --initial-advertise-peer-urls http://127.0.0.1:2400 \
  --initial-cluster b=http://127.0.0.1:2400 --quota-backend-bytes 8589934592 "$@" > $D/../etcdbench.log.txt 2>&1 & EPID=$!; sleep 2; }
stop() { kill $EPID; wait $EPID 2>/dev/null || true; }
for r in 1 2 3; do $B -mode fsync -dir /var/lib/k8s-cp2 -n 2000 -label run$r >> $OUT; done
for fs in fsync nofsync; do
  if [ $fs = nofsync ]; then start --unsafe-no-fsync; else start; fi
  for r in 1 2 3; do $B -mode seq -n 2000 -size 1024 -label $fs-run$r >> $OUT; done
  for c in 1 8 32 128 512; do for r in 1 2 3; do $B -mode conc -clients $c -conns 4 -dur 5s -size 1024 -label $fs-run$r >> $OUT; done; done
  stop
done
rm -rf $D
