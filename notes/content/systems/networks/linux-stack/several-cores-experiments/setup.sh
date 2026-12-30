# One namespace that is a router with two cards: in0 receives, out0 would send.
# Only this namespace is touched. The other ends of both cards stay silent.
N=several-cores
ip netns del $N 2>/dev/null
ip netns add $N
n() { ip netns exec $N "$@"; }
n sysctl -q net.ipv4.ip_forward=1 net.ipv4.conf.all.rp_filter=0 net.ipv4.conf.default.rp_filter=0
n ip link add in0 type veth peer name in1
n ip link add out0 type veth peer name out1
for d in lo in0 in1 out0 out1; do n ip link set $d up; done
n ip addr add 10.0.1.1/24 dev in0
n ip addr add 10.0.2.1/24 dev out0
n ip neigh add 10.0.2.2 dev out0 lladdr $(n cat /sys/class/net/out1/address)
n ip neigh add 10.0.1.2 dev in0 lladdr $(n cat /sys/class/net/in1/address)

# A second namespace for stages.c, one cable away. Packets of 1500 bytes cross it.
# The receiving card has a polling thread of its own, which plays the card's interrupt.
# Merging (GRO) is off unless MERGE=1, so that the receiver has more to do than the sender.
ip netns del $N-b 2>/dev/null
ip netns add $N-b
ip -n $N link add a0 type veth peer name b0 netns $N-b
ip -n $N addr add 10.0.9.1/24 dev a0; ip -n $N-b addr add 10.0.9.2/24 dev b0
ip -n $N link set a0 up; ip -n $N-b link set b0 up; ip -n $N-b link set lo up
n ethtool -K a0 tso off gso off >/dev/null
if [ -n "$MERGE" ]; then ip netns exec $N-b ethtool -K b0 gro on >/dev/null
else ip -n $N-b link set dev b0 xdp obj $B/pass.bpf.o sec xdp; ip netns exec $N-b ethtool -K b0 gro off >/dev/null; fi
ip netns exec $N-b sh -c 'echo 1 > /sys/class/net/b0/threaded; echo 1 > /sys/class/net/b0/queues/rx-0/rps_cpus; echo 0 > /sys/class/net/b0/queues/rx-0/rps_cpus'
n sh -c 'echo 1 > /sys/class/net/a0/queues/rx-0/rps_cpus'     # acknowledgements go to the sender's CPU
