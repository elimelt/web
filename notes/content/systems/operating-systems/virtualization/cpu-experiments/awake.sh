#!/bin/bash
# awake.sh: round trips between two threads while the processors may halt, and while a busy loop keeps them from halting
gcc -O2 -pthread -o pingpong pingpong.c; gcc -O1 -pthread -o busyloop busyloop.c
sed 's/volatile("pause")/volatile("")/' busyloop.c > nopause.c; gcc -O1 -pthread -o nopause nopause.c
tag() { sed "s/^{/{\"busyloop\":$1,/"; }
for i in 1 2 3 4 5 6 7; do
  ./pingpong block 0 1 20000 | tag false
  ./busyloop 1 & sleep 0.2; ./pingpong block 0 1 20000 | tag true; wait
  ./pingpong block 0 0 20000 | tag false
  ./pingpong spin 0 1 20000 | tag false
done
for i in 1 2 3 4 5 6 7; do
  ./pingpong block 0 1 20000 | tag false
  ./nopause 1 & sleep 0.2; ./pingpong block 0 1 20000 | tag '"without pause"'; wait
done
