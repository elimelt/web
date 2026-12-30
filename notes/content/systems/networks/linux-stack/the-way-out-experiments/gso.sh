#!/bin/bash
# gso.sh [rounds]: the same TCP stream cut into packets at three places.
#   card    64 KB buffers all the way, the device would cut (veth passes them on whole)
#   edge    the kernel cuts just before the driver (tso off)
#   tcp     TCP builds one buffer per packet (gso_max_segs 1)
# Everything the sender does, ACKs included, runs on CPU 1; the receiver on CPU 3.
cd "$(dirname "$0")"; . ./setup.sh; trap down EXIT
secs=${SECS:-2}
idle() { awk '/^cpu1 /{print $5+$6}' /proc/stat; }
for r in $(seq ${1:-1}); do for c in $(shuf -e card edge tcp); do
  PLAIN=1 up
  ip netns exec $A sh -c 'echo 2 > /sys/class/net/wa/queues/rx-0/rps_cpus'
  ip netns exec $B sh -c 'echo 8 > /sys/class/net/wb/queues/rx-0/rps_cpus'
  inA tc qdisc add dev wa root pfifo_fast
  case $c in edge) inA ethtool -K wa tso off ;; tcp) inA ethtool -K wa tso off; ip -n $A link set wa gso_max_segs 1 ;; esac
  nsenter --net=/run/netns/$B taskset -c 3 ./send sink 3>&- 4>&- & k=$!
  sleep .1
  for m in time count; do
    q=; [ $m = count ] && { (sleep .5; inA ./out count wa 1 > /tmp/count.$$) & q=$!; }
    i0=$(idle); t0=$(date +%s%N)
    s=$(inA taskset -c 1 ./send tcp 10.77.0.2 $secs 1 cubic)
    t1=$(date +%s%N); i1=$(idle)
    [ -n "$q" ] && wait $q
    [ $m = time ] && line="\"bytes\":$s,\"busy\":$(((t1-t0)/1000 - (i1-i0)*10000)),\"us\":$(((t1-t0)/1000))"
  done
  echo "{\"cut\":\"$c\",\"round\":$r,$line,\"count\":[$(cat /tmp/count.$$)]}"
  kill $k; down
done; done
