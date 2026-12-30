echo never > /sys/kernel/mm/transparent_hugepage/enabled
echo 0 > /sys/block/vda/queue/rotational
for g in 0 7; do echo $g > /sys/kernel/mm/lru_gen/enabled; echo "=== generations $g, swap on a disk"
mkswap /dev/vda >/dev/null; swapon /dev/vda; ./shared_page; swapoff /dev/vda; done
echo 1G > /sys/block/zram0/disksize; mkswap /dev/zram0 >/dev/null; swapon /dev/zram0; echo "=== zram"; ./shared_page
