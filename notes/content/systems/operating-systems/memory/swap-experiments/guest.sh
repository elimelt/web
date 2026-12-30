# in the guest: /w/jobs has lines "SWAP IDLE BUSY CODE PASSES PAGES SWAPPINESS LRUGEN"
mkdir -p /d; mount -t ext4 /dev/vdb /d
echo never > /sys/kernel/mm/transparent_hugepage/enabled
for d in vda vdb; do echo 128 > /sys/block/$d/queue/read_ahead_kb; echo 0 > /sys/block/$d/queue/rotational; done
echo "kernel $(uname -r)"; free -k | sed -n 2p
while read s i b c p f sw lru seed; do
  echo $lru > /sys/kernel/mm/lru_gen/enabled
  echo $sw > /proc/sys/vm/swappiness
  case $s in
  none) ;;
  disk) echo 0 > /sys/module/zswap/parameters/enabled; mkswap /dev/vda >/dev/null; swapon /dev/vda;;
  zswap) echo 1 > /sys/module/zswap/parameters/enabled; mkswap /dev/vda >/dev/null; swapon /dev/vda;;
  zram) echo 1 > /sys/block/zram0/reset; echo 1G > /sys/block/zram0/disksize; mkswap /dev/zram0 >/dev/null; swapon /dev/zram0;;
  esac
  echo 3 > /proc/sys/vm/drop_caches
  echo "## swap=$s idle=$i busy=$b code=$c file=$f swappiness=$sw gen=$lru seed=$seed"
  t0=$(cut -d' ' -f1 /proc/uptime)
  timeout -s KILL 100 /d/squeeze $i $b $c $p /d/$f $seed; echo "status=$? from=$t0 to=$(cut -d' ' -f1 /proc/uptime)"
  case $s in zram) echo "mm_stat $(cat /sys/block/zram0/mm_stat)"; swapoff /dev/zram0;; disk|zswap) swapoff /dev/vda;; esac
  dmesg -c | grep -i 'oom-kill\|out of memory' | cut -c1-200
done < /w/jobs
