#!/bin/bash
# rounds.sh [ROUNDS]: seconds for a round of squeeze.c in a group with 128 MB, with no swap and with a swap file.
cd "$(dirname "$0")"; MIX=mix.pages; F=$PWD/swapfile
G=/sys/fs/cgroup/memory$(sed -n 's/^[0-9]*:memory://p' /proc/self/cgroup)/swap-rounds; mkdir $G; echo 134217728 > $G/memory.limit_in_bytes
clean() { swapoff $F 2>/dev/null; [ -f $F ] && unlink $F; rmdir $G; }
trap clean EXIT
dd if=/dev/zero of=$F bs=1M count=256 status=none; chmod 600 $F; sync $F; mkswap $F >/dev/null
go() { dd of=squeeze oflag=nocache conv=notrunc,fdatasync count=0 status=none
  echo "## $1 idle=$2 busy=$3 seed=$4"; sh -c 'echo $$ > '$G'/cgroup.procs; echo 1000 > /proc/self/oom_score_adj; exec timeout 25 ./squeeze "$@"' _ $2 $3 24 5 $MIX $4 | grep pass=; echo 0 > $G/memory.force_empty; }
for r in $(seq ${1:-3}); do
  for w in "96 24" "0 120"; do
    go none $w $r
    swapon $F; go disk $w $r; swapoff $F
  done
done
