mkdir -p /d; mount -t ext4 /dev/vda /d; echo "KERNEL $(uname -r)"; free -m
echo 128 > /sys/block/vda/queue/read_ahead_kb
for r in 1 2 3; do for GEN in n y; do echo $GEN > /sys/kernel/mm/lru_gen/enabled
echo "## $r $GEN group"; ./sched -H 48 -e 640 /d h E s640 E | grep events
echo "## $r $GEN whole"; ./sched -n -H 48 -e 640 /d h s300 E s340 E | grep events
echo "## $r $GEN burst"; ./sched -n -H 48 -e 640 /d h s640 E a120 E | grep events
done; done
