#!/bin/bash
# beside.sh OUT SET: one reader whose part of the file outgrows its group, with others beside it.
# What do "some" and "full" say over 6 seconds? And a reader that starts out too large.
H=$(dirname "$0"); M=/sys/fs/cgroup/memory/loom U=/sys/fs/cgroup/unified/loom
mkdir $M $U; trap 'kill $(cat $U/cgroup.procs) 2>/dev/null; sleep .3; rmdir $M $U' EXIT
echo 128M > $M/memory.limit_in_bytes
go() { ( echo 1000 > /proc/self/oom_score_adj; echo $BASHPID > $M/cgroup.procs; echo $BASHPID > $U/cgroup.procs; exec "$H/work" "$@" > /tmp/beside.$1 ) & }
val() { { read -r _ _ _ _ s; read -r _ _ _ _ f; } < $U/memory.pressure; read -r _ _ _ _ i < $U/io.pressure; echo "$(date +%s%N) ${s#total=} ${f#total=} ${i#total=}"; }
for what in alone counter-same-cpu counter-other-cpu three-counters-other-cpus cold-170; do
  echo 1 > /proc/sys/vm/drop_caches
  rm -f /tmp/beside.reader; : > /tmp/beside.reader
  R="$2 100 160 12"; [ $what = cold-170 ] && R="$2 170 170 12"
  go reader 2 $R
  case $what in
    counter-same-cpu) go counter 2;;
    counter-other-cpu) go counter 1;;
    three-counters-other-cpus) go counter 0; go counter 1; go counter 3;;
  esac
  while [ "$(wc -l < /tmp/beside.reader)" -lt 14 ]; do sleep .05; done
  read -r t0 s0 f0 i0 < <(val); sleep 4; read -r t1 s1 f1 i1 < <(val)
  awk -v w=$what -v t=$((t1-t0)) -v s=$((s1-s0)) -v f=$((f1-f0)) -v i=$((i1-i0)) -v l=$(tail -1 /tmp/beside.reader | cut -d' ' -f3) 'BEGIN{printf "%s some %.1f full %.1f io %.1f lookups/s %d\n", w, s*1e5/t, f*1e5/t, i*1e5/t, l*2}' >> "$1"
  kill $(cat $U/cgroup.procs) 2>/dev/null; wait
done
