#!/bin/bash
# compile.sh SOURCE BUILD: counts page requests while mm/ is compiled from scratch by processes of group 4242.
# BUILD is a kernel build directory after "make O=BUILD olddefconfig prepare modules_prepare".
find "$2/mm" -name '*.o' -delete
./lists setpriv --regid 4242 --clear-groups make -s -C "$1" O="$2" -j4 mm/
