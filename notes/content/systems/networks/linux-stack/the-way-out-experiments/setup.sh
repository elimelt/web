#!/bin/bash
# setup.sh up <Mbit/s> | down : two namespaces, a veth pair and the emulated link at its far end.
# inA and inB run a command in a namespace's network but keep this mount namespace (for the bpf mount).
A=the-way-out-a; B=the-way-out-b
inA() { nsenter --net=/run/netns/$A "$@"; }
inB() { nsenter --net=/run/netns/$B "$@"; }
up() {
  ip netns add $A; ip netns add $B
  ip link add wa netns $A numtxqueues 1 numrxqueues 1 type veth peer name wb netns $B numtxqueues 1 numrxqueues 1
  ip -n $A addr add 10.77.0.1/24 dev wa; ip -n $B addr add 10.77.0.2/24 dev wb
  [ -z "$PLAIN" ] && { inB ./link attach wb ${1:-1000} || return 1; }
  ip -n $A link set wa up; ip -n $B link set wb up
  [ -n "$PLAIN" ] && inB ethtool -K wb gro on       # with XDP or GRO, the peer polls
  ip netns exec $B sh -c 'echo 1 > /sys/class/net/wb/threaded'
  sleep .2
  taskset -pc 3 $(pgrep '^napi/wb') > /dev/null    # the link has CPU 3 to itself
  ip -n $A neigh replace 10.77.0.2 dev wa lladdr $(ip netns exec $B cat /sys/class/net/wb/address)
}
down() { ip netns del $A; ip netns del $B; umount /tmp/the-way-out-bpf 2>/dev/null; }
[ "$0" = "${BASH_SOURCE[0]}" ] && "$@"
true
