#!/bin/bash
# host-migrate.sh BIN_DIR: what moving a page costs. 2 GB of memory in small pages, half of them given back at random;
# then the kernel compacts everything, and the time is divided by the pages it moved.
B=$1
n() { awk '/^pgmigrate_success/ { print $2 }' /proc/vmstat; }
for r in 1 2 3; do
  $B/frag 1 2 $r 2048 > /tmp/hp-ready & p=$!
  while ! grep -q ready /tmp/hp-ready; do sleep 0.2; done
  a=$(n); t=$(date +%s%N); echo 1 > /proc/sys/vm/compact_memory; u=$(date +%s%N); b=$(n)
  echo "{\"moved\": $((b - a)), \"ms\": $(((u - t) / 1000000)), \"ns_per_page\": $(((u - t) / (b - a)))}"
  kill $p; wait $p 2> /dev/null; rm /tmp/hp-ready
done
