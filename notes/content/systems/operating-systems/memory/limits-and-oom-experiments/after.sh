C=/sys/fs/cgroup; P=$C/shop; uname -r; dmesg -n 1; mount -o remount,size=95% /tmp; grep MemTotal /proc/meminfo; echo -1000 > /proc/self/oom_score_adj
cp leak server; cp leak helper; cp leak job; cp leak late
into() { g=$1; a=$2; shift 2; sh -c 'echo '$a' > /proc/self/oom_score_adj; echo $$ > '$g'/cgroup.procs; exec "$@"' x "$@"; }
killed() { dmesg | sed -n 's/.*Killed process [0-9]* (\([a-z]*\)).*/\1/p' | tr '\n' ' '; }
for r in 1 2 3; do
 mkdir $P; echo 256M > $P/memory.max; dmesg -c > /dev/null; rm -f /tmp/s /l
 into $P 0 ./server hold 100 & into $P 0 ./helper hold 40 & sleep 1
 into $P 400 ./job shm 1000 /l & j=$!; wait $j
 echo "AFTER $r killed $(killed); charged $(($(cat $P/memory.current)/1048576)) MB"
 into $P 0 ./late hold 3 & sleep 2
 echo "THEN $r killed $(killed); events $(tr '\n' ' ' < $P/memory.events)"
 echo 1 > $P/cgroup.kill; wait; rmdir $P
done
for r in 1 2 3; do
echo "g$r shm 100 0 10 300 0 0" | ./victims
echo "m$r shm 100 0 10 300 0 0" | ./victims 0 2000
done
./server hold 100 & a=$!; echo 0 > /proc/$a/oom_score_adj; ./helper hold 10 & b=$!; echo 300 > /proc/$b/oom_score_adj; sleep 1; echo "oom_score server $(cat /proc/$a/oom_score) helper $(cat /proc/$b/oom_score)"
