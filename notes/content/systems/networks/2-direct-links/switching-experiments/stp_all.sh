#!/bin/sh
# Every change five times, side by side: each run has its own namespace and sleeps most of the time.
# With "quiet": plugging in and cutting s1-s2, three times each, 7.5 minutes, nobody broadcasting.
cd "$(dirname "$0")" || exit
d=$(mktemp -d)
one() { unshare -nm --propagation private sh -c "mount -t sysfs sysfs /sys && python3 stp_runs.py '$1' $2 $3" > "$d/$(echo "$1" | tr ' ' _)-$2"; }
if [ "$1" = quiet ]; then
  for i in 1 2 3; do one "plug s1-s3" $i quiet & one "cut s1-s2" $i quiet & done
else
  for w in "power on" "plug s1-s3" "cut s1-s2" "cut s1-s3" "cut s2-s3"; do
    for i in 1 2 3 4 5; do one "$w" $i & done
  done
fi
wait
cat "$d"/* > "stp${1:+-$1}.jsonl"
wc -l "stp${1:+-$1}.jsonl"
