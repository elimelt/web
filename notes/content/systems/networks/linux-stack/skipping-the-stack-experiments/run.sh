#!/bin/bash
# Times the exits. Each call takes about 85 s: run it several times on an idle machine and append.
#   ./build.sh; ./setup.sh; ./run.sh >> ladder.jsonl
cd ${1:-/tmp/skip}
exits="idle xdp_drop tc_drop raw_drop input_drop sock_filter sock_full"
for x in recv recvmmsg recv_gro recv_xdp xsk; do exits="$exits $x:2 $x:3"; done   # on the kernel thread's CPU, and on another
for round in 1 2 3; do
  for x in $exits; do
    if [ $x = idle ]; then ./ladder xdp_drop 0 1; else READER_CPU=${x#*:} ./ladder ${x%:*} 500000 1; fi
  done
  exits=$(echo $exits | tr ' ' '\n' | tac)          # the other way round next time
done
