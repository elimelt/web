#!/bin/sh
# Counts only, no timings: the deque hands out every task once, and both
# schedulers of ws.c compute what the plain function does.
set -e
cd "$(dirname "$0")"
out=$(mktemp -d)
gcc -O2 -Wall -pthread -o "$out/deque" deque.c
gcc -O2 -pthread -o "$out/ws" ws.c
"$out/deque" 5000000
want=$("$out/ws" seq fib 1 27 0 | sed 's/.*"result":\([0-9]*\).*/\1/')
for mode in ws central; do
  for workers in 1 2 3; do
    got=$("$out/ws" $mode fib $workers 27 2 | sed 's/.*"result":\([0-9]*\).*/\1/')
    [ "$got" = "$want" ] || { echo "$mode, $workers workers: $got, not $want"; exit 1; }
  done
done
echo "ws and central agree with the plain function"
rm -r "$out"
