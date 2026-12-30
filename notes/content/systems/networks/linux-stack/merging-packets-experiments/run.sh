#!/bin/bash
# Repeats everything, as root, in a network namespace that it removes again.
# Needs gcc, node, clang, libbpf and a vmlinux.h (its folder in $VMLINUX).
set -e
cd "$(dirname "$0")"; notes=../../../../..; t=$(mktemp -d); n=merging-packets
trap 'ip netns del $n; rm -r $t' EXIT
gcc -O2 -Wall -o $t/gro gro.c
gcc -O2 -Wall -pthread -o $t/price price.c
gcc -O2 -Wall -o $t/skb skb.c -lbpf
clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -I"$VMLINUX" -I. -c skb.bpf.c -o $t/skb.bpf.o

# Which buffers? The kernel's answer for each row, and what a router sends on.
ip netns add $n
for dev in in0:10.77.0.1/24 out0:10.77.9.1/24; do
  ip -n $n tuntap add ${dev%%:*} mode tap
  ip -n $n addr add ${dev#*:} dev ${dev%%:*}
  ip -n $n link set ${dev%%:*} up
done
ip -n $n neigh add 10.77.9.9 lladdr 02:00:00:00:09:09 dev out0
ip netns exec $n sh -c 'echo 1 > /proc/sys/net/ipv4/ip_forward
  echo 0 > /proc/sys/net/ipv4/conf/all/rp_filter; echo 0 > /proc/sys/net/ipv4/conf/in0/rp_filter'
node sequences.mjs > rows.txt
ip netns exec $n $t/gro in0 2 out0 < rows.txt > buffers.txt 2> forwarded.txt
(cd $notes; node $OLDPWD/figure-rows.mjs states) > figure-states.txt
(cd $notes; node $OLDPWD/figure-rows.mjs rows) | ip netns exec $n $t/gro in0 2 out0 > figure-buffers.txt
ip netns del $n

# What a buffer costs. Alone on the machine, please.
./price.sh $t/price 9 > price.jsonl
./price.sh $t/price 9 copy > copy.jsonl

# The fields of the sk_buffs of a connection with 45, 9 and 1 packets a buffer.
for k in 45 9 1; do
  $t/skb $t/skb.bpf.o 4 > $t/shots & sleep 2
  ip netns exec $n $t/price gro0 2 $k 6; wait
  sed "s/^{/{\"k\":$k,/" $t/shots | sort -u
done > $t/skb.jsonl
echo "sk_buffs: compare $t/skb.jsonl with skb.jsonl"; cat $t/skb.jsonl | cut -c1-300 | tail -3
