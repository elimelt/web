#!/bin/sh
# Where byte 5,000,000 of a file sits in ext2's block map, asked of e2fsprogs.
# Writes one byte there in a file that is otherwise a hole, so every pointer
# block on the way holds a single number. Needs no root.
set -eu
t=$(mktemp -d); trap 'rm -r "$t"' EXIT
mkdir "$t/in"
printf x | dd of="$t/in/f" bs=1 seek=5000000 status=none
truncate -s 8M "$t/ext2.img"
mkfs.ext2 -q -F -b 4096 -d "$t/in" "$t/ext2.img"
debugfs -R 'stat /f' "$t/ext2.img" 2>/dev/null | sed -n '/^BLOCKS/,$p'
python3 -I - "$t/ext2.img" <<'P'
import re, subprocess, sys
img = sys.argv[1]
stat = subprocess.run(["debugfs", "-R", "stat /f", img], capture_output=True, text=True).stdout
disk = open(img, "rb").read()
for kind, n in re.findall(r"\((D?IND)\):(\d+)", stat):
    b = disk[int(n) * 4096:][:4096]
    print(kind, "block", n, "uses entries", [i for i in range(1024) if any(b[i * 4:i * 4 + 4])])
P
