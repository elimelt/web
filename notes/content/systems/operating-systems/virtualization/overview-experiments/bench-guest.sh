#!/bin/sh
# guest version: /proc/uptime timing (busybox date has no %N)
P=$1; F=$2; R=$3
for r in $(seq $R); do for w in gzip bzip2 sha256sum; do
  s=$(cut -d' ' -f1 /proc/uptime); /bin/busybox $w -c $F > /dev/null 2>&1 || /bin/busybox $w $F >/dev/null; e=$(cut -d' ' -f1 /proc/uptime)
  echo "{\"env\":\"${4:-native}\",\"run\":$r,\"work\":\"$w\",\"s\":$(awk "BEGIN{print $e-$s}")}"
done; done
