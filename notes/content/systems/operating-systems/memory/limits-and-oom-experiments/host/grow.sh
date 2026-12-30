#!/bin/bash
# grow.sh OUT FILE OLD: the working set of a program grows past its group's limit.
# 128 MB in a memory group of its own (v1), pressure from a v2 group.
M=/sys/fs/cgroup/memory/loom U=/sys/fs/cgroup/unified/loom
mkdir $M $U; trap 'kill $P 2>/dev/null; sleep .3; rmdir $M $U' EXIT
echo 128M > $M/memory.limit_in_bytes
echo 1 > /proc/sys/vm/drop_caches 2>/dev/null
( echo 1000 > /proc/self/oom_score_adj; echo $BASHPID > $M/cgroup.procs; echo $BASHPID > $U/cgroup.procs
  dd if="$3" of=/dev/null bs=1M 2>/dev/null
  exec "$(dirname "$0")/work" reader 2 "$2" 60 180 60 > "$1.work" ) & P=$!
sleep .5
while kill -0 $P 2>/dev/null; do
  read -r up _ < /proc/uptime
  u=$(<$M/memory.usage_in_bytes); { read -r _ _ _ _ s; read -r _ _ _ _ f; } < $U/memory.pressure
  { read -r _ _ _ _ i; } < $U/io.pressure
  r=$(grep -E '^total_(workingset_refault_file|workingset_refault|mapped_file|cache|rss) ' $M/memory.stat | tr '\n' ' ')
  echo "$up $u ${s#total=} ${f#total=} ${i#total=} $r"; sleep .5
done > "$1.psi"
