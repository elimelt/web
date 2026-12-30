#!/bin/sh
# others.sh DIR: builds and runs the small programs the text quotes.
cd "$(dirname "$0")"
O=$1
off="-fno-stack-protector -U_FORTIFY_SOURCE"
san="-fsanitize=bounds,object-size -fno-sanitize-recover"
short() { grep -E "role|ERROR|detected|error" | sed 's/ on address.*//; s/^==[0-9]*==//' | tail -1; }
echo "canary.c"; gcc -O2 -w canary.c -o "$O/canary-fork" && "$O/canary-fork"
echo "stale.c: none, distro, ubsan, asan"
for f in "$off" "" "$off $san" "$off -fsanitize=address"; do gcc -O2 -w $f stale.c -o "$O/stale"; "$O/stale" 2>&1 | short; done
echo "stale.rs"; rustc -O stale.rs -o "$O/stale-rs" 2>&1 | short
echo "pointer.c 16: ubsan"; gcc -O2 -w $off $san pointer.c -o "$O/pointer" && "$O/pointer" 16
echo "fields.c: 17 and 20 bytes, copy then string"; gcc -O2 -w fields.c -o "$O/fields"
for n in 17 20; do for m in copy string; do "$O/fields" $m $n 2>&1 | short; done; done
echo "locals.c at -O0: without and with -fstack-protector-strong"
for f in "" "-fstack-protector-strong"; do gcc -O0 -w $off $f locals.c -o "$O/locals"; "$O/locals" 2>&1; done
