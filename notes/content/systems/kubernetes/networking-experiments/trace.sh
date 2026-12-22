#!/bin/bash
# trace.sh OUTDIR: the kernel's own trace of the first packet of one connection to Service
# dist/dist, in iptables mode (-j TRACE in the raw table, read with "nft monitor trace", which
# works because iptables 1.8 here uses the nf_tables backend) and in nftables mode (a private
# table at priority raw that sets nftrace). Also saves the full rule dumps the figure is built from.
# Runs kube-proxy in its own network namespace "kptrace"; nothing touches the host ruleset.
set -e; OUT=$1; HERE=$(cd $(dirname $0); pwd); NS=kptrace; mkdir -p $OUT
DIP=$(python3 -I $HERE/objects.py get dist dist | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["spec"]["clusterIP"])')
for mode in iptables nftables; do
  $HERE/netns.sh down $NS; $HERE/netns.sh up $NS 6448
  ip netns exec $NS python3 -I $HERE/server.py 8080 & SRV=$!
  ip netns exec $NS /opt/k8s/bin/kube-proxy --kubeconfig /opt/k8s/cluster/cp5.kubeconfig --proxy-mode $mode \
    --hostname-override kpnode --cluster-cidr 10.244.0.0/16 --conntrack-max-per-core 0 \
    --conntrack-tcp-timeout-established 0 --conntrack-tcp-timeout-close-wait 0 --oom-score-adj 0 \
    --metrics-bind-address 127.0.0.1:10249 --healthz-bind-address 127.0.0.1:10256 -v 2 > $OUT/kp-trace-$mode.txt 2>&1 & KP=$!
  for i in $(seq 50); do grep -q "SyncProxyRules complete" $OUT/kp-trace-$mode.txt && break; sleep 0.2; done; sleep 2
  if [ $mode = iptables ]; then
    ip netns exec $NS iptables-save -t nat > $OUT/demo-iptables-nat.txt
    ip netns exec $NS iptables -t raw -A OUTPUT -d $DIP/32 -p tcp --syn -j TRACE
  else
    ip netns exec $NS nft list table ip kube-proxy > $OUT/demo-nft.txt
    ip netns exec $NS nft add table ip kptrace
    ip netns exec $NS nft "add chain ip kptrace out { type filter hook output priority -300; }"
    ip netns exec $NS nft add rule ip kptrace out ip daddr $DIP tcp flags syn meta nftrace set 1
  fi
  for k in 1 2 3; do
    ip netns exec $NS timeout 2 nft monitor trace > $OUT/trace-$mode-$k.txt 2>&1 & MON=$!; sleep 0.5
    ip netns exec $NS ${CONNLAT:-/home/claude/scratch/networking/bin/connlat} dist $DIP 80 1 > $OUT/trace-$mode-$k.endpoint.txt
    wait $MON || true
  done
  kill $KP $SRV; wait $KP $SRV 2>/dev/null || true
done
$HERE/netns.sh down $NS
echo "dist clusterIP $DIP" > $OUT/trace-meta.txt
