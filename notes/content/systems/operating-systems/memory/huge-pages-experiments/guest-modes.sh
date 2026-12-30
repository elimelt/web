uname -r
T=/sys/kernel/mm/transparent_hugepage
echo 0 > /proc/sys/vm/compaction_proactiveness; echo always > $T/enabled
for s in 1 2; do for d in always defer defer+madvise madvise never; do for a in huge plain; do
  echo $d > $T/defrag
  ./frag 1 2 $s 0 ${LEAVE:-8192} > /tmp/ready & p=$!
  while ! grep -q ready /tmp/ready; do sleep 0.2; done
  echo "MODE $d $a seed $s $(tail -1 /proc/buddyinfo | cut -c20-)"
  ./faults 128 $a 4 12
  kill $p; wait $p 2>/dev/null; sleep 1
done; done; done
