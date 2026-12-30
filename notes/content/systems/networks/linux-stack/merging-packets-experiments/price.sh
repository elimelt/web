#!/bin/bash
# Usage (as root, on a quiet machine): price.sh <price> <rounds> [copy] >> price.jsonl
# With `copy`, the few configurations that show what the copying costs (copy.jsonl).
# Every configuration once a round, in turning order. <price> is the compiled price.c.
n=merging-packets; dev=gro0
ip netns add $n 2>/dev/null
if ! ip -n $n link show $dev >/dev/null 2>&1; then
  ip -n $n tuntap add $dev mode tap vnet_hdr
  ip -n $n addr add 10.77.0.1/24 dev $dev
  ip -n $n link set $dev up
  ip -n $n neigh add 10.77.0.2 lladdr 02:00:00:00:00:09 dev $dev
fi
all=("45" "15" "9" "5" "3" "1" "45 swap=1" "45 swap=3" "45 swap=5" "45 swap=15" "45 off" "45 sum" "45 off sum")
[ "$3" = copy ] && all=("45" "23" "1" "45 trunc" "23 trunc" "1 trunc")
n_all=${#all[@]}
for ((r = 0; r < $2; r++)); do
  for ((i = 0; i < ${#all[@]}; i++)); do
    set -- "$1" "$2" ${all[(i * (r % 2 ? n_all - 1 : 1) + r * 5) % n_all]}
    ip netns exec $n timeout 20 "$1" $dev 2 $3 6000 $4 $5
  done
done
