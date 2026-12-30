mkdir -p /d; mount -t ext4 /dev/vda /d; echo "KERNEL $(uname -r)"
echo 128 > /sys/block/vda/queue/read_ahead_kb
for r in 1 2 3; do for GEN in n y; do echo $GEN > /sys/kernel/mm/lru_gen/enabled
h=""; for k in 1 2 3 4 5 6; do h="$h h"; echo "## $r $GEN reads $k"; ./sched -H 48 -e 32 -f 4 /d $h s320 | grep -E "^look|^stat"; done
m=""; for k in 1 2 3; do m="$m m"; echo "## $r $GEN touches $k"; ./sched -H 48 -e 32 -f 4 /d $m s320 | grep -E "^look|^stat"; done
echo "## $r $GEN dontcache"; ./sched -D -H 48 -e 32 -f 4 /d h s320 | grep -E "^look|^stat"
done; done
