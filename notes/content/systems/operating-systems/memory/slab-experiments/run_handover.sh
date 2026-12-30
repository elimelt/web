#!/bin/sh
# Goes into the guest as run.sh, see lab.sh.
lab() { echo "$1" > /proc/slab_lab; echo "@@ $1"; cat /proc/slab_lab; }
for b in 1 100; do for to in 0 1; do lab "hand 192 2000 $b $to"; done; done
