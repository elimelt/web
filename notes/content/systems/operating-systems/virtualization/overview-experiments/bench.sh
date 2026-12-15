#!/bin/sh
# usage: bench.sh PREFIX FILE RUNS  -- PREFIX is empty (native) or qemu-x86_64
P=$1; F=$2; R=$3
for r in $(seq $R); do for w in gzip bzip2 sha256sum; do
  s=$(date +%s%N); $P /bin/busybox $w -c $F > /dev/null 2>&1 || $P /bin/busybox $w $F >/dev/null; e=$(date +%s%N)
  echo "{\"env\":\"${4:-native}\",\"run\":$r,\"work\":\"$w\",\"s\":$(echo "($e-$s)/1000000000" | awk "{print ($e-$s)/1e9}")}"
done; done
