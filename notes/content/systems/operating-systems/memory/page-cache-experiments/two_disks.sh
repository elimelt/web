#!/bin/bash
# two_disks.sh OUT: for on-slow-disk.sh "25 500". Three times: 1,000 MB written to the fast disk with nothing else going on,
# then the same while another program fills memory with data for the slow one.
set -eu
B=${BUILD:-$(dirname "$0")}
for i in 1 2 3; do
  "$B/writer" "$DISK2/b" 1000 plain > "$1-alone$i"; rm "$DISK2/b"
  "$B/writer" "$DISK/big" 6000 plain > /dev/null 2>&1 & A=$!
  sleep 4
  "$B/writer" "$DISK2/b" 1000 plain > "$1-with$i"; rm "$DISK2/b"
  kill -9 $A; wait $A 2>/dev/null || true; rm "$DISK/big"; sync -f "$DISK"
done
