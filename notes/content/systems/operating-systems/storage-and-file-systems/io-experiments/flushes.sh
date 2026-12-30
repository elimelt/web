#!/bin/bash
# flushes.sh DIR: flushes.py on DIR's own file system, and on an ext4 with its default options, on a loop
# device over a file in DIR. "below" counts the flushes that DIR's disk got in the same time, per call.
# Three rounds. As root, with the machine to itself.
H=$(cd "$(dirname "$0")" && pwd); W=$(df --output=source "$1" | tail -1)
W=/sys/block/$(basename "$W")/stat; D=$(mktemp -d "$1/flushes-XXXX"); cd "$D"; mkdir m
truncate -s 256M img; mkfs.ext4 -q -F img; L=$(losetup --direct-io=on -f --show img); mount "$L" m
trap 'cd /; umount "$D/m"; losetup -d "$L"; rm "$D/img" "$D/f"; rmdir "$D/m" "$D"' EXIT
for m in "$(df --output=target "$1" | tail -1)" "$D/m"; do findmnt -no FSTYPE,OPTIONS "$m"; done
below() { awk '{print $16}' "$W"; }
for i in 1 2 3; do
  echo "here:          $(python3 "$H/flushes.py" f)"
  a=$(below); r=$(python3 "$H/flushes.py" m/f); b=$(below)
  echo "default ext4:  $r; below: $(((b - a) / 1000)).$(printf %03d $(((b - a) % 1000)))"
done
