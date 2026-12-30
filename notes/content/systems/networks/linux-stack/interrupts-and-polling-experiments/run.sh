#!/bin/bash
# The recorded runs, on an otherwise quiet machine: ./run.sh shared|price|defer|same
#   shared  the program and the kernel's work on its packets on CPU 1
#   price   a clock-reading loop on CPU 1, the program on CPU 2
#   defer   the same with a NAPI in a thread, and a timer in place of the next interrupt
#   same    three ways to share CPU 1, all on a device with a NAPI of its own
#   (shared takes the number of the repeat: run it for 1 to 5)
# Rates go up in one repeat and down in the next. Each part takes under 90 seconds.
cd "$(dirname "$0")"; mkdir -p data
order() { if [ $(($1 % 2)) = 1 ]; then echo "${@:2}"; else echo "${@:2}" | tr ' ' '\n' | tac; fi; }
RATES="2000 10000 30000 60000 100000 130000 160000 200000 300000 400000 550000 700000 850000 1000000"
# One run, and again if something else kept the senders' CPUs from sending what was asked.
one() {
  for try in 1 2 3 4 5 6; do
    out=$(./rx "${@:3}")
    [ "$(echo "$out" | jq '.sent / .secs > .97 * .asked or .asked == 1')" = true ] && break; sleep 0.5
  done
  echo "{\"how\":\"$1\",\"rep\":$2,\"tries\":$try,${out#\{}"
}
case $1 in
shared)
  exec > data/shared-$2.jsonl
  rep=$2
  ./setup.sh rps
  for r in $(order $rep $RATES); do one kernel $rep rate=$r tx=0,3 rx=1 work=2000 secs=0.4; done
  for r in $(order $rep 1500000 2000000); do one kernel $rep rate=$r tx=0,3,2 rx=1 work=2000 secs=0.4; done
  ./setup.sh first
  for r in $(order $rep $RATES); do one program $rep rate=$r tx=0,3 rx=1 work=2000 dev=iap1 poll=1 usecs=50 secs=0.4; done
  ./setup.sh thread
  for r in $(order $rep 100000 200000 400000 1000000); do one thread $rep rate=$r tx=0,3 rx=1 work=2000 dev=iap1 secs=0.4; done
  for r in $(order $rep 2000000); do one thread $rep rate=$r tx=0,3,2 rx=1 work=2000 dev=iap1 secs=0.4; done
  ;;
price)
  ./setup.sh rps
  for rep in 1 2 3; do
    for r in $(order $rep 1 2000 5000 10000 20000 30000 50000 100000 200000 300000 500000 700000 1000000); do
      one kernel $rep rate=$r tx=0,3 rx=2 steal=1 spin=1 secs=0.5; done
  done > data/price.jsonl ;;
defer)
  for rep in 1 2 3; do for flush in $(order $rep 0 20000 50000 200000); do
    ./setup.sh first
    ip netns exec iap-rx sh -c "echo $((flush ? 2 : 0)) > /sys/class/net/iap1/napi_defer_hard_irqs; echo $flush > /sys/class/net/iap1/gro_flush_timeout"
    for r in 1 2000 20000 100000 300000; do
      one $flush $rep rate=$r tx=0 rx=3 steal=1 spin=1 dev=iap1 secs=0.4; done
  done; done > data/defer.jsonl ;;
same)
  few() { for r in $(order $rep 30000 200000 400000 1000000); do
    one $1 $rep rate=$r tx=0,3 rx=1 work=2000 dev=iap1 "${@:2}" secs=0.4; done; }
  for rep in 1 2 3 4; do
    ./setup.sh first; few first; few ask poll=1
    ./setup.sh thread; few thread
  done > data/same.jsonl ;;
esac
./setup.sh down
