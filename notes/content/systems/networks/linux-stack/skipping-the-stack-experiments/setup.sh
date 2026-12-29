#!/bin/bash
# skip-tx: the sender writes to relay0; an XDP program on relay1 passes each frame on through sk0.
# skip-rx: sk1 (10.7.0.2), the receiver under test.
# sk1's NAPI runs in a kernel thread, whose CPU time can be read. A timer polls the ring every
# 100 us, as a card that delays its interrupts would, so every exit sees the same batches.
set -e; P=${NS:-skip}
ip netns del $P-tx 2>/dev/null || true; ip netns del $P-rx 2>/dev/null || true
[ "$1" = down ] && exit
ip netns add $P-tx; ip netns add $P-rx
q="numtxqueues 1 numrxqueues 1"
ip -n $P-tx link add relay0 $q type veth peer name relay1 $q
ip link add sk0 netns $P-tx address 02:00:00:00:00:01 $q type veth peer name sk1 netns $P-rx address 02:00:00:00:00:02 $q
ip -n $P-tx addr add 10.7.0.1/24 dev sk0; ip -n $P-rx addr add 10.7.0.2/24 dev sk1
for d in relay0 relay1 sk0; do ip -n $P-tx link set $d up; done
ip -n $P-rx link set sk1 up; ip -n $P-rx link set lo up
ip netns exec $P-rx ethtool -K sk1 gro on
ip netns exec $P-tx ethtool -K sk0 gro on
[ "$1" = plain ] && exit
ip netns exec $P-tx ethtool -K sk0 tso off     # only then does veth poll frames that a program sent, too
ip netns exec $P-rx sh -c 'cd /sys/class/net/sk1; echo 1 > threaded; echo 100000 > gro_flush_timeout; echo 1000000000 > napi_defer_hard_irqs'
