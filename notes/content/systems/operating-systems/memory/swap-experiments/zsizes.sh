mkdir -p /d; mount -t ext4 /dev/vdb /d
for a in lzo-rle lz4 zstd; do
 for k in $(cat kinds); do
  echo 1 > /sys/block/zram0/reset; echo $a > /sys/block/zram0/comp_algorithm; echo 256M > /sys/block/zram0/disksize
  echo "$a $k $(./zsizes /d/$k.pages /tmp/s)"
  echo "SIZES $a $k"; gzip -9c /tmp/s | base64
  echo END
 done
done
