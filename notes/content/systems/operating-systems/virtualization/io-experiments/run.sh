#!/bin/sh
# virtio-blk completions vs interrupts at several queue depths (fio, io_uring, O_DIRECT 4 KiB random reads)
F=/home/claude/vexp/io/fio.dat
[ -f $F ] || fio --name=prep --filename=$F --size=4G --rw=write --bs=1M --direct=1 >/dev/null
irq(){ awk '/virtio1-req.0/{s=0; for(i=2;i<=5;i++) s+=$i; print s}' /proc/interrupts; }
for r in 1 2 3; do for qd in 1 2 4 8 16 32 64; do
  a=$(irq); out=$(fio --name=q --filename=$F --size=4G --rw=randread --bs=4k --direct=1 --ioengine=io_uring --iodepth=$qd --runtime=8 --time_based --output-format=json)
  b=$(irq)
  echo "$out" | python3 -c "
import json,sys; j=json.load(sys.stdin)['jobs'][0]['read']
print(json.dumps(dict(run=$r,qd=$qd,ios=j['total_ios'],iops=round(j['iops']),lat_us=round(j['lat_ns']['mean']/1e3,1),irqs=$b-$a,irq_per_io=round(($b-$a)/j['total_ios'],3))))"
done; done
