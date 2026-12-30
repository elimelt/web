#!/bin/bash
# Results: redis_witness.txt, run on 29 December 2026.
# Checks the witness claim against a real Redis. Needs redis-server, redis-cli, gcc.
set -e; D=$(mktemp -d); S=$(cd "$(dirname "$0")"; pwd); gcc -O2 -o $D/w $S/redis_witness.c; cd $D
redis-server --port 7399 --save "" --daemonize yes --dir $D >/dev/null; sleep 1
C="redis-cli -p 7399"; $C info server | grep redis_version
N=${1:-10000000}
load(){ xargs -n 1000 echo PFADD $1 | $C --pipe | tail -1; }
./w all $N | load all; ./w witness $N > wit; load wit < wit; ./w hidden 1000 > hid; load hid < hid
echo "all $N: $($C pfcount all)"; echo "witnesses $(wc -l < wit): $($C pfcount wit)"; echo "hidden $(wc -l < hid): $($C pfcount hid)"
echo "union: $($C pfcount all wit)"; echo "strlen all: $($C strlen all)"; head -3 hid
$C get all | tail -c +17 | md5sum; $C get wit | tail -c +17 | md5sum
$C shutdown nosave || true
