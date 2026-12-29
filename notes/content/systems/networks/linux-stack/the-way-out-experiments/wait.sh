#!/bin/bash
# wait.sh [rounds]: how long a 60-byte packet needs to get out of the machine
# while another program sends all it can, for several queues above the ring.
cd "$(dirname "$0")"; . ./setup.sh
rate=${RATE:-1000}; n=${N:-350}; secs=${SECS:-0.8}
tcA() { inA tc "$@"; }
one() {  # name, qdisc, bulk command, probe priority
  tcA qdisc del dev wa root 2>/dev/null
  case $2 in
    fifo)  tcA qdisc add dev wa root pfifo limit 1000 ;;
    bands) tcA qdisc add dev wa root pfifo_fast ;;
    shaped) inA ./shape.sh wa $rate 7001 ;;
  esac
  ./link clear
  [ -n "$3" ] && { inA taskset -c 0 ./send $3 > /dev/null & sleep .3; }
  local b0=$(./link stats) q
  inA taskset -c 1 ./send probe 10.77.0.2 $n 1000 $4 & local p=$!
  wait $p; local b1=$(./link stats)
  q=$(inA tc -s qdisc show dev wa | grep -o 'backlog [0-9A-Za-z]*b [0-9]*p' | head -1)   # not during: it holds the link up for a millisecond
  while pgrep -x send -a | grep -qv sink; do sleep .02; done; sleep .1
  echo "{\"cfg\":\"$1\",\"round\":$r,\"rate\":$rate,\"backlog\":\"$q\",\"before\":[$b0],\"after\":[$b1],\"ns\":[$(./link read $n | head -1 | tr ' ' ,)]}"
}
up $rate
nsenter --net=/run/netns/$B taskset -c 2 ./send sink 3>&- 4>&- & sink=$!
trap 'kill $sink; down' EXIT
TCP="tcp 10.77.0.2 $secs"
BULK="bulk 10.77.0.2 $secs"
for r in $(seq ${1:-1}); do for c in $(shuf -e ${CFG:-alone fifo priority shaped tcp1 tcp32}); do
  case $c in
    alone)    one $c bands  ""               6 ;;
    fifo)     one $c fifo   "$BULK 2400000"  6 ;;
    priority) one $c bands  "$BULK 2400000"  6 ;;
    shaped)   one $c shaped "$BULK 2400000"  6 ;;
    crowded)  # the same, while three programs compute on the CPUs that send
      for u in 0 1 2; do timeout 2 taskset -c $u sh -c 'while :; do :; done' & done
      one $c shaped "$BULK 2400000"  6; sleep 1 ;;
    tcp1)     one $c fifo   "$TCP 1 cubic"   6 ;;
    tcp32)    one $c fifo   "$TCP 32 cubic"  6 ;;
  esac
done; done
