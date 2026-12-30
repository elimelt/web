mkdir -p /d; mount -t ext4 /dev/vda /d; echo "KERNEL $(uname -r)"
echo 128 > /sys/block/vda/queue/read_ahead_kb
for r in 1 2 3; do for GEN in n y; do echo $GEN > /sys/kernel/mm/lru_gen/enabled
for B in 40 60 80 100 120 140; do echo "## $GEN moved $B"; ./sched -H 64 -f 4 /d h h F b$B F b$B F b$B F b$B F b$B F b$B F b$B F b$B; done
done; done
