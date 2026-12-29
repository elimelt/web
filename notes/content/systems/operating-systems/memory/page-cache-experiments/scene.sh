#!/bin/bash
# scene.sh OUT MODE [LIMIT_MB]: the big writer (MODE as in writer.c) beside the small neighbour on one slow disk, for on-slow-disk.sh.
# With LIMIT_MB the machine's dirty limit is that for the run, half of it in the background, and the old setting comes back after.
set -eu
B=${BUILD:-$(dirname "$0")}
if [ -n "${3:-}" ]; then
  R=$(cat /proc/sys/vm/dirty_ratio) G=$(cat /proc/sys/vm/dirty_background_ratio)
  trap 'echo $R > /proc/sys/vm/dirty_ratio; echo $G > /proc/sys/vm/dirty_background_ratio' EXIT
  echo $(($3 << 20)) > /proc/sys/vm/dirty_bytes; echo $(($3 << 19)) > /proc/sys/vm/dirty_background_bytes
fi
"$B/neighbour" "$DISK" 34 > "$1.near" & N=$!
while ! grep -q ready "$1.near" 2>/dev/null; do sleep 0.1; done
sleep 4
awk '{print "began", $1 * 1000000}' /proc/uptime > "$1.far"
"$B/writer" "$DISK/big" 4000 "$2" >> "$1.far"
wait $N
