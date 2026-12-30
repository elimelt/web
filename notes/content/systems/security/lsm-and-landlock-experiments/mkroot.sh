#!/bin/bash
# mkroot.sh DIR: a small Debian-like tree to chroot into. Its user, rosa (uid 1000), and her key are made up.
# Needs python3.13, gcc, and landlock.h of Linux 7.4 in $INC/linux/.
set -eu
R=$1; cd "$(dirname "$0")"
mkdir -p "$R"/{usr/bin,usr/lib/x86_64-linux-gnu,usr/lib64,usr/share,etc,tmp,home/rosa/.ssh,home/rosa/report/out}
for l in bin lib lib64; do ln -sfn usr/$l "$R/$l"; done
for p in box probe; do gcc -Wall -O1 -static -I"$INC" -o "$R/usr/bin/$p" $p.c; done
gcc -Wall -O1 -static -o "$R/usr/bin/door" door.c; chmod 4755 "$R/usr/bin/door"
cp /usr/bin/python3.13 "$R/usr/bin/python3"; cp -L /usr/bin/cat "$R/usr/bin/cat"
cp -r /usr/lib/python3.13 "$R/usr/lib/"; rm -f "$R/usr/lib/python3.13/sitecustomize.py"
for so in $(ldd /usr/bin/python3.13 /usr/bin/cat | grep -o '/lib/x86_64[^ ]*' | sort -u); do cp -L "$so" "$R/usr/lib/x86_64-linux-gnu/"; done
cp -L /lib64/ld-linux-x86-64.so.2 "$R/usr/lib/x86_64-linux-gnu/"
ln -sfn ../lib/x86_64-linux-gnu/ld-linux-x86-64.so.2 "$R/usr/lib64/ld-linux-x86-64.so.2"
cp -r /usr/share/zoneinfo "$R/usr/share/"; ln -sfn /usr/share/zoneinfo/Europe/Paris "$R/etc/localtime"
echo root:x:0:0:root:/root:/bin/sh > "$R/etc/passwd"; echo rosa > "$R/etc/door.deny"; ldconfig -r "$R"
H=$R/home/rosa; cp report.py "$H/report/"; printf 'mon,3\ntue,4\n' > "$H/report/data.csv"
TZ=Europe/Paris touch -d '2026-12-29 09:30' "$H/report/data.csv"
echo 'made-up key' > "$H/.ssh/id_ed25519"; chmod 700 "$H/.ssh"; chmod 600 "$H/.ssh/id_ed25519"; chown -R 1000:1000 "$H"
