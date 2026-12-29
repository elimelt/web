mkdir -p /d; mount -t ext4 /dev/vda /d; echo "KERNEL $(uname -r)"; echo n > /sys/kernel/mm/lru_gen/enabled
echo 128 > /sys/block/vda/queue/read_ahead_kb
T=/sys/kernel/tracing; echo 20000 > $T/buffer_size_kb
for e in mm_vmscan_lru_isolate mm_vmscan_lru_shrink_active mm_vmscan_lru_shrink_inactive mm_vmscan_memcg_reclaim_begin mm_vmscan_memcg_reclaim_end; do echo 1 > $T/events/vmscan/$e/enable; done
cat /sys/block/vda/queue/read_ahead_kb
echo 0 > $T/tracing_on; ./sched -H 64 -e 32 /d h h > /dev/null; echo > $T/trace; echo 1 > $T/tracing_on
./sched -H 64 -e 16 /d h h F s256 L; echo 0 > $T/tracing_on
grep -v "^#" $T/trace > /tmp/t; wc -l /tmp/t; head -14 /tmp/t; echo ...; tail -40 /tmp/t; echo ISO; awk '/lru_isolate/{for(i=1;i<=NF;i++) if($i~/^(nr_requested|nr_taken|lru)=/) printf "%s ",$i; print ""}' /tmp/t | sort | uniq -c | sort -rn | head -40
