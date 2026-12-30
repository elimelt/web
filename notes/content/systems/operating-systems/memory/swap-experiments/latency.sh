#!/bin/bash
# latency.sh [ROUNDS]: one touch of a page that is in memory, never used, in zram, in zswap or in a swap file. Needs root,
# version 1 memory groups and a /dev/zram0 that nobody uses. Everything is switched off again at the end, whatever happens.
cd "$(dirname "$0")"; MIX=mix.pages; N=8192; F=$PWD/swapfile; Z=/sys/block/zram0
[ "$(cat $Z/disksize)" = 0 ] || { echo "zram0 is in use"; exit 1; }
G=/sys/fs/cgroup/memory$(sed -n 's/^[0-9]*:memory://p' /proc/self/cgroup)/swap-latency; mkdir $G
ALGO=$(sed 's/.*\[\(.*\)\].*/\1/' $Z/comp_algorithm); ZS=$(cat /sys/module/zswap/parameters/enabled)
clean() { swapoff /dev/zram0 2>/dev/null; swapoff $F 2>/dev/null; echo $ZS > /sys/module/zswap/parameters/enabled
  echo 1 > $Z/reset; echo $ALGO > $Z/comp_algorithm; [ -f $F ] && unlink $F; rmdir $G; }
trap clean EXIT
dd if=/dev/zero of=$F bs=1M count=128 status=none; chmod 600 $F; sync $F
on() { mkswap $1 2>/dev/null >&2 && swapon -p 10 $1; }
go() { echo "$1 $(sh -c 'echo $$ > '$G'/cgroup.procs; exec ./latency "$@"' _ $2 $N $MIX $3 $G/memory.force_empty)"; }
for r in $(seq ${1:-5}); do
  go memory warm $r; go fresh gone $r
  for a in lzo-rle lz4; do
    echo 1 > $Z/reset; echo $a > $Z/comp_algorithm; echo 128M > $Z/disksize
    on /dev/zram0; go zram-$a swap $r; swapoff /dev/zram0
  done
  on $F; go disk swap $r
  echo Y > /sys/module/zswap/parameters/enabled; go zswap swap $r; echo $ZS > /sys/module/zswap/parameters/enabled
  swapoff $F
done
