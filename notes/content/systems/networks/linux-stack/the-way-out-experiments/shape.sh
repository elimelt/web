#!/bin/sh
# shape.sh <device> <link rate in Mbit/s> <port that goes first>
dev=$1 most=$(($2 * 95 / 100))mbit
size="burst 3k cburst 3k overhead 24"

tc qdisc add dev $dev root handle 1: \
  htb default 20 r2q 1000
tc class add dev $dev parent 1: \
  classid 1:1 htb $size rate $most
tc class add dev $dev parent 1:1 \
  classid 1:10 htb $size prio 0 \
  rate $(($2 / 10))mbit ceil $most
tc class add dev $dev parent 1:1 \
  classid 1:20 htb $size prio 1 \
  rate $(($2 * 85 / 100))mbit ceil $most
tc filter add dev $dev parent 1: \
  protocol ip u32 \
  match ip dport $3 0xffff flowid 1:10
