#!/bin/bash
# tsq.sh: bulk TCP (cubic) on the 1 Gbit/s link: what stands in the qdisc, and for one of the connections the
# congestion window, the packets on their way (unacked), and t, the bytes of memory held in qdisc and ring.
cd "$(dirname "$0")"; . ./setup.sh
up 1000; nsenter --net=/run/netns/$B taskset -c 2 ./send sink 3>&- 4>&- & sink=$!; sleep .5; trap 'kill $sink; down' EXIT
inA tc qdisc add dev wa root pfifo limit 1000
for n in 1 8 32; do
  inA taskset -c 0 ./send tcp 10.77.0.2 7 $n cubic > /dev/null &
  sleep 2.5
  for i in 1 2 3 4 5; do
    sleep .7
    echo "$n connections, qdisc $(inA tc -s qdisc show dev wa | grep -o 'backlog.*p '); each" $(inA ss -tinm | grep unacked | tail -1 | grep -oE '\bcwnd:[0-9]+|unacked:[0-9]+|\brtt:[0-9.]+|\bt[0-9]+,|pacing_rate [0-9]+|[a-z]+_limited:[0-9a-z]+')
  done
  while pgrep -x send -a | grep -qv sink; do sleep .1; done
done
