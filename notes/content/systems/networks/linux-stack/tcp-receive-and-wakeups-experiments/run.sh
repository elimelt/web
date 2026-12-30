#!/bin/bash
# Usage (as root, on a machine that does nothing else):
#   ./run.sh build | wake | herd | lowat | bursts | link     each part takes under 90 seconds
# Raw output goes to raw/. summarize.py turns it into results.json.
set -e
cd "$(dirname "$0")"; B=${BUILD:-/tmp/trw}; mkdir -p $B raw
if [ "$1" = build ]; then
  for p in wake herd lowat moves server; do gcc -O2 -Wall -Wno-unused-result -o $B/$p $p.c -lpthread; done; exit
fi
[ "$1" = link ] && exec python3 link.py > raw/link.jsonl
ns=tcp-receive-and-wakeups-$1; ip netns add $ns; trap "ip netns del $ns" EXIT; ip -n $ns link set lo up
in="ip netns exec $ns"
case $1 in
wake) : > raw/wake.txt
  for r in 1 2 3 4 5; do
    order="spin awake halted same busy"; [ $((r % 2)) = 0 ] && order="busy same halted awake spin"
    for m in $order; do $in $B/wake $m 500 | sed "s/^/$m $r /" >> raw/wake.txt; done
  done ;;
herd) : > raw/herd.jsonl
  for r in 1 2 3; do
    for s in accept own-level own-exclusive shared-level shared-edge; do
      for n in 1 2 4 8 16 32 64; do $in $B/herd $s $n 200 >> raw/herd.jsonl; done
    done
  done
  for s in accept own-level own-exclusive shared-level shared-edge; do $in $B/herd $s 8 1000 >> raw/herd.jsonl; done
  $in $B/herd own-exclusive 8 600 3 2000 >> raw/herd.jsonl ;;
lowat) : > raw/lowat.jsonl
  for r in 1 2 3 4 5; do
    order="1 8192 32768 65536"; [ $((r % 2)) = 0 ] && order="65536 32768 8192 1"
    for w in $order; do $in $B/lowat $w 400 >> raw/lowat.jsonl; done
  done ;;
bursts) : > raw/bursts.jsonl # not timed: does one accept an event leave a client behind?
  for r in 1 2 3 4 5 6 7 8 9 10; do $in $B/herd shared-edge-once 8 300 3 2000 >> raw/bursts.jsonl || true; done ;;
esac
