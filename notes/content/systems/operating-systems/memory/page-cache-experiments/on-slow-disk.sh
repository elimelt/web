#!/bin/bash
# on-slow-disk.sh "MB_PER_S..." SIZE_MB CMD...: runs CMD with $DISK (and $DISK2 for a second speed), the root of an ext4 on
# a loop device over slowdisk. The device gets the queue settings of the machine's own disk. Everything is taken down at the
# end, whatever happens. Needs root and FUSE.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); B=${BUILD:-$HERE}; SPEEDS=$1; SIZE=$2; shift 2
T=$(mktemp -d "${LAB:-/tmp}/slow.XXXXXX"); LOOPS=()
clean() {
  for i in 1 2; do umount "$T/m$i" 2>/dev/null || true; done
  for l in "${LOOPS[@]}"; do losetup -d "$l" || true; done
  sleep 0.3
  for i in 1 2; do umount "$T/f$i" 2>/dev/null || true; rm -f "$T/f$i" "$T/img$i"; rmdir "$T/m$i" 2>/dev/null || true; done
  rmdir "$T" || true
}
trap clean EXIT
i=0
for s in $SPEEDS; do
  i=$((i + 1)); truncate -s "${SIZE}M" "$T/img$i"
  mkfs.ext4 -q -E lazy_itable_init=0,lazy_journal_init=0 "$T/img$i"
  touch "$T/f$i"; mkdir "$T/m$i"
  "$B/slowdisk" "$T/img$i" "$T/f$i" "$s" 100
  l=$(losetup -f --show --direct-io=on "$T/f$i"); LOOPS+=("$l"); q=/sys/block/${l#/dev/}/queue
  echo mq-deadline > "$q/scheduler"; echo 1 > "$q/rotational"; echo 75000 > "$q/wbt_lat_usec"; echo 128 > "$q/read_ahead_kb"
  mount "$l" "$T/m$i"
done
export DISK=$T/m1 DISK2=$T/m2
"$@"
