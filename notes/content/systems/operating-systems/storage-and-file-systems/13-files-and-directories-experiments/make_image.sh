#!/bin/sh
# Makes disk.img: a 1 MiB ext4 volume with 4 KiB blocks and one block group,
# without journal, checksums or 64-bit fields, so its structures are at their
# plainest. The clock, UUID and hash seed are fixed: the same e2fsprogs
# (1.47.0) gives the same bytes. Needs no root.
set -eu
t=$(mktemp -d); trap 'rm -r "$t"' EXIT
mkdir -p "$t/home/ada"
head -c 300000 /dev/zero | tr '\0' z > "$t/home/ada/big.bin"
echo 'Every block told you the number of the next one.' > "$t/home/ada/notes.txt"
ln "$t/home/ada/notes.txt" "$t/home/todo.txt"
find "$t" -exec touch -d '2026-12-29 00:00 UTC' {} +
truncate -s 1M disk.img
export E2FSPROGS_FAKE_TIME=1798502400
mkfs.ext4 -q -F -b 4096 -I 256 -N 32 -U 5ca1ab1e-0000-4000-8000-000000000013 \
  -E hash_seed=5ca1ab1e-0000-4000-8000-000000000014,root_owner=0:0,lazy_itable_init=0 \
  -O none,extent,filetype,sparse_super,large_file,ext_attr,dir_index,extra_isize,flex_bg \
  -d "$t" disk.img
