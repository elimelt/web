mkdir -p /d; mount -t ext4 /dev/vdb /d
for a in lzo-rle lz4 zstd; do for k in python-objects v8-objects sqlite compiler source-text floats compressed; do
  echo 1 > /sys/block/zram0/reset; echo $a > /sys/block/zram0/comp_algorithm; echo 512M > /sys/block/zram0/disksize
  t=6; [ $k = compressed ] && t=100; echo "$a $k $(./zfill /d/$k.pages $t)"
done; done
