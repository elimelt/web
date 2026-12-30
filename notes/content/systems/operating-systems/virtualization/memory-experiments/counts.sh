#!/bin/sh
# Guest-kernel events that each cost at least one VM exit under shadow paging, per workload.
snap(){ echo $(awk '/^pgfault /{f=$2} /^pgmajfault /{m=$2} END{print f}' /proc/vmstat) $(awk '/^ctxt/{print $2}' /proc/stat) $(awk '/^processes/{print $2}' /proc/stat); }
run(){ name=$1; shift; a=$(snap); s=$(date +%s%N); "$@" >/dev/null 2>&1; e=$(date +%s%N); b=$(snap)
  set -- $a $b; echo "{\"work\":\"$name\",\"secs\":$(awk "BEGIN{print ($e-$s)/1e9}"),\"pgfault\":$(($4-$1)),\"ctxt\":$(($5-$2)),\"forks\":$(($6-$3))}"; }
for r in 1 2 3; do
run fork-exec-true sh -c 'for i in $(seq 2000); do /bin/true; done'
run bzip2 bzip2 -k -c /home/claude/vexp/dbt/c.txt
run gcc-compile gcc -O2 -c /home/claude/vexp/exits/exitbench.c -o /tmp/x.o
done
