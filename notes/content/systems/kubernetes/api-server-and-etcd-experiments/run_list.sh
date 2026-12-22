#!/bin/bash
# run_list.sh OUT.jsonl ROUND: one round of LIST measurements on cp1 (watch cache on, :6444)
# and its companion API server on the same etcd with the configmaps watch cache off (:16444).
OUT=$1; R=$2; B=/home/claude/scratch/api-server-and-etcd/bin/k8sbench
API=$(cat /var/lib/k8s-cp1/apiserver.pid); NOC=$(cat /var/lib/k8s-cp1/nocache.pid); ET=$(cat /var/lib/k8s-cp1/etcd.pid)
C=https://127.0.0.1:6444; N=https://127.0.0.1:16444
for ns in bench-1k bench-10k bench-50k; do
  case $ns in bench-1k) reps=8;; bench-10k) reps=4;; bench-50k) reps=2;; esac
  for acc in json proto; do
    $B list -server $C -ns $ns -mode rv0 -accept $acc -reps $reps -apipid $API -etcdpid $ET -label "cache-rv0-r$R" >> $OUT
    $B list -server $C -ns $ns -mode consistent -accept $acc -reps $reps -apipid $API -etcdpid $ET -label "cache-consistent-r$R" >> $OUT
    $B list -server $N -ns $ns -mode consistent -accept $acc -reps $reps -apipid $NOC -etcdpid $ET -label "etcd-consistent-r$R" >> $OUT
  done
  $B list -server $C -ns $ns -mode paged -limit 500 -reps $reps -apipid $API -etcdpid $ET -label "cache-paged-r$R" >> $OUT
  $B list -server $N -ns $ns -mode paged -limit 500 -reps $reps -apipid $NOC -etcdpid $ET -label "etcd-paged-r$R" >> $OUT
  $B list -server $C -ns $ns -mode watchlist -reps $reps -apipid $API -etcdpid $ET -label "cache-watchlist-r$R" >> $OUT
done
