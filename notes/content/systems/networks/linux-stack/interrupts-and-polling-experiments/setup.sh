#!/bin/bash
# Two namespaces joined by a veth pair.
#   setup.sh rps       the receiving side hands every packet to CPU 1 (receive packet steering)
#   setup.sh thread    the receiving veth has a NAPI of its own, in a kernel thread on CPU 1
#   setup.sh first     the same, and the thread goes before every ordinary program, as a softirq does
#   setup.sh down
ip netns del iap-tx 2>/dev/null; ip netns del iap-rx 2>/dev/null
[ "$1" = down ] && exit 0
set -e
ip netns add iap-tx; ip netns add iap-rx
ip link add iap0 netns iap-tx type veth peer name iap1 netns iap-rx
ip -n iap-tx addr add 10.77.0.1/24 dev iap0; ip -n iap-rx addr add 10.77.0.2/24 dev iap1
ip -n iap-tx link set iap0 up; ip -n iap-rx link set iap1 up; ip -n iap-tx link set lo up; ip -n iap-rx link set lo up
in_rx() { ip netns exec iap-rx "$@"; }
if [ "$1" = rps ]; then
  in_rx sh -c 'echo 2 > /sys/class/net/iap1/queues/rx-0/rps_cpus'
else
  in_rx ethtool -K iap1 gro on                          # veth gets a NAPI only with GRO
  ip netns exec iap-tx ethtool -K iap0 tso off >/dev/null  # and uses it for UDP only without this
  in_rx sh -c 'echo 1 > /sys/class/net/iap1/threaded'
  sleep 0.2
  for p in $(pgrep 'napi/iap1'); do taskset -pc 1 $p >/dev/null; [ "$1" != first ] || chrt -f -p 1 $p; done
fi
