#!/bin/bash
# Usage: mapreduce.sh LOG EMPTY_FOLDER
# Needs partition.awk beside it. Files are left to look at.
here=$(cd "$(dirname "$0")" && pwd)
log=$(realpath "$1")
cd "$2" || exit 1
export LC_ALL=C
split -n l/8 -a 1 --numeric-suffixes "$log" part.

map() {
  awk '{print $7}' part.$1 | sort |
    awk -v R=4 -v m=$1 -f "$here/partition.awk"
}
reduce() {
  sort -m map.*.$1 | uniq -c > out.$1
}

for m in {0..7}; do map $m & done
wait
for r in {0..3}; do reduce $r & done
wait
sort -r -n out.* | head -n 5
