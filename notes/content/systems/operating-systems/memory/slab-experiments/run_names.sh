#!/bin/sh
# Goes into the guest as run.sh, see lab.sh.
mkdir -p /mnt; mount -t ext4 -o loop,ro,noatime names.img /mnt || exit
./names /mnt 2400 120 12 100 48 1 "${1:-5}"
