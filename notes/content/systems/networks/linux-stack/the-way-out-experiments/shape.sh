#!/bin/sh
# shape.sh <device> <rate, 95% of the link's>
dev=$1 rate=$2 burst=${BURST:-15k}

tc qdisc add dev $dev root \
  handle 1: tbf rate $rate \
  burst $burst limit 20m
tc qdisc add dev $dev parent 1: \
  handle 2: pfifo_fast
