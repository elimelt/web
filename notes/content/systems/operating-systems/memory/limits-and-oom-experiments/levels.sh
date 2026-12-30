C=/sys/fs/cgroup
uname -r; mount -t ext4 -o ro /dev/vda /mnt || echo NOMOUNT
into() { g=$1; shift; sh -c 'echo $$ > '$g'/cgroup.procs; exec "$@"' x "$@"; }
at() { awk -v t=$2 '$2<=t && NF==2 {m=$1} END{print m+0}' $1; }
ev() { tr '\n' ' ' < $1/memory.events; }
echo "== one group, 128 MB"
for r in 1 2 3; do for level in max high; do for kind in own disk; do
  G=$C/a; mkdir $G; echo 1 > /proc/sys/vm/drop_caches; echo 128M > $G/memory.$level
  into $G ./use $kind 200 /l & p=$!
  n=0; while [ $n -lt 60 ] && ! grep -q done /l 2>/dev/null && [ -d /proc/$p ]; do sleep 1; n=$((n+1)); done
  wait_s=$n
  echo "ONE $r $level $kind after ${n}s: got $(at /l 999) MB, at 1s $(at /l 1) 5s $(at /l 5) 15s $(at /l 15) 30s $(at /l 30) 60s $(at /l 60), alive $([ -d /proc/$p ] && grep -q done /l && echo finished || { grep -q done /l && echo finished || { grep -q . /proc/$p/stat 2>/dev/null && echo running || echo dead; }; }), charged $(($(cat $G/memory.current)/1048576)), events $(ev $G)"
  [ $level = high ] && [ $kind = own ] && [ $r = 1 ] && cat $G/memory.pressure
  [ $level = high ] && [ $kind = own ] && [ $r = 1 ] && awk 'NR%4==0' /l | tr '\n' ';' && echo
  echo 1 > $G/cgroup.kill; wait; rmdir $G; rm -f /l
done; done; done
echo "== two groups in a parent of 256 MB: a has read 100 MB, b takes 300"
P=$C/p; mkdir $P; echo +memory > $P/cgroup.subtree_control; echo 256M > $P/memory.max
for r in 1 2 3; do for prot in none low min; do for kind in disk own; do
  mkdir $P/a $P/b; echo 1 > /proc/sys/vm/drop_caches
  [ $prot != none ] && echo 100M > $P/memory.$prot && echo 100M > $P/a/memory.$prot
  into $P/a dd if=/mnt/f of=/dev/null bs=1M count=92 2>/dev/null
  into $P/a sleep 1000 & q=$!
  a0=$(($(cat $P/a/memory.current)/1048576))
  into $P/b sh -c 'exec ./use '$kind' 300 /l' 2>/dev/null & p=$!
  n=0; while [ $n -lt 60 ] && ! grep -q done /l 2>/dev/null && [ -d /proc/$p ]; do sleep 1; n=$((n+1)); done
  echo "TWO $r $prot $kind: a $a0 -> $(($(cat $P/a/memory.current)/1048576)) MB, b got $(at /l 999), a: $(ev $P/a) b: $(ev $P/b)"
  echo 1 > $P/a/cgroup.kill; echo 1 > $P/b/cgroup.kill; wait; rmdir $P/a $P/b; echo 0 > $P/memory.low; echo 0 > $P/memory.min; rm -f /l
done; done; done
