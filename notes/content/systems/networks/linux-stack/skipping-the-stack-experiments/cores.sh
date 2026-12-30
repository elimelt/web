#!/bin/bash
# Two comparisons the bars don't show, in many short rounds. About 80 s a call; append several.
#   ./cores.sh >> cores.jsonl
# At 500,000/s: what a message header costs, and what waking a program on another CPU costs.
# At 6,000,000/s, more than the senders can do: how many packets get through on one CPU and on two.
cd ${1:-/tmp/skip}
runs="xdp_drop:2:0 recv:2:500000 recvmsg:2:500000 recvmmsg:2:500000 recv:3:500000 recv_awake:3:500000 recv:2:6000000 recv:3:6000000"
for round in 1 2 3 4 5 6 7; do
  ./call
  for r in $runs; do IFS=: read x cpu rate <<<"$r"; READER_CPU=$cpu ./ladder $x $rate 1; done
  runs=$(echo $runs | tr ' ' '\n' | tac)
done
