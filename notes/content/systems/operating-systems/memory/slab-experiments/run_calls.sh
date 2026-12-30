#!/bin/sh
# Goes into the guest as run.sh, see lab.sh.
lab() { echo "$1" > /proc/slab_lab; echo "@@ $1"; cat /proc/slab_lab; }
for o in same back mixed; do for r in 1 2 3; do lab "run 192 2000 $o 0 400"; done; done
lab "run 192 2000 same 21"
lab "run 192 2000 same 100"
lab "run 192 600 same 0"
lab "run 1144 600 mixed 0 100"
lab "run 64 2000 mixed 0 100"
lab "page 200"
