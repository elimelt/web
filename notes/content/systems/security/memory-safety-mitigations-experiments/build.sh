#!/bin/sh
# build.sh DIR: the seven builds of the one bug, into DIR.
# GCC 13.3 on Ubuntu 24.04. "distro" passes no hardening flag at all.
set -eu
cd "$(dirname "$0")"
O=$1
off="-fno-stack-protector -U_FORTIFY_SOURCE"
gcc -O2 -w $off over.c -o "$O/none"
gcc -O2 -w $off -fstack-protector-strong over.c -o "$O/canary"
gcc -O2 -w $off -D_FORTIFY_SOURCE=3 over.c -o "$O/fortify"
gcc -O2 -w over.c -o "$O/distro"
gcc -O2 -w $off -fsanitize=bounds,object-size -fno-sanitize-recover over.c -o "$O/ubsan"
gcc -O2 -w $off -fsanitize=address over.c -o "$O/asan"
rustc -O over.rs -o "$O/rust"
