C=/sys/fs/cgroup; P=$C/shop
uname -r; mount -t ext4 -o ro /dev/vda /mnt || echo NOMOUNT; mount -o remount,size=95% /tmp
mb() { echo $(($(cat $1)/1048576)); }
into() { g=$1; shift; sh -c 'echo $$ > '$g'/cgroup.procs; exec "$@"' x "$@"; }
dmesg -n 1; cp leak server; cp leak job; cp leak reader
grep MemTotal /proc/meminfo
echo "== guard: server holds 100 MB, job leaks 10 MB/s into /tmp or its own; limit 256"
mkdir $P; echo +memory > $P/cgroup.subtree_control
for r in 1 2 3 4 5; do for kind in shm own; do for set in "none max none" "guard max none" "guard 224M none" "guard max cache" ; do
  set -- $set
  echo 256M > $P/memory.max; echo $2 > $P/memory.high; mkdir $P/server $P/job; rm -f /l /tmp/s; echo 1 > /proc/sys/vm/drop_caches
  dmesg -c > /dev/null
  into $P/server ./server hold 100 & s=$!
  c=0; [ $3 = cache ] && { into $P/server ./reader hold 40 /mnt/f & c=$!; }
  sleep 3; p0=$(sed -n 's/some.*total=//p' $P/memory.pressure)
  g=0; [ $1 = guard ] && { ./guard $P $P/job & g=$!; }
  sleep 0.3
  into $P/job ./job $kind 10 /l & j=$!
  n=0; while [ $n -lt 300 ]; do sleep 0.2; n=$((n+1)); [ -d /proc/$s ] && [ -d /proc/$j ] || break; done; at=$(mb $P/memory.current); sleep 1
  k=$(dmesg | sed -n 's/.*Killed process [0-9]* (\([a-z]*\)).*anon-rss:\([0-9]*\)kB.*/\1:\2kB/p' | tr '\n' ' ')
  p1=$(sed -n 's/some.*total=//p' $P/memory.pressure)
  echo "GUARD $r $kind [$*] job got $(tail -1 /l | tr ' ' '@')s; kernel killed: ${k:-nobody}; server $([ -d /proc/$s ] && echo alive || echo dead), job $([ -d /proc/$j ] && echo alive || echo dead), stalled $(((p1-p0)/1000)) ms, events $(tr '\n' ' ' < $P/memory.events)"
  echo 1 > $P/cgroup.kill; [ $g != 0 ] && kill $g 2>/dev/null; wait 2>/dev/null; rmdir $P/server $P/job
done; done; done
