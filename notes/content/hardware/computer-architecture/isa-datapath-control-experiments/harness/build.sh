#!/bin/sh
# Builds each Embench-IoT benchmark as a freestanding RV32 ELF with clang/lld.
# usage: build.sh <embench-iot dir> <out dir> <march> <opt>   e.g. rv32im -O2
set -e
E=$1; OUT=$2; MARCH=$3; OPT=$4
H=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
CC="clang --target=riscv32-unknown-elf -march=$MARCH -mabi=ilp32 $OPT -ffreestanding -fno-common -nostdlib -nostdinc -isystem $(clang -print-resource-dir)/include -I$H/include -I$E/support -DHAVE_BOARDSUPPORT_H -DGLOBAL_SCALE_FACTOR=1 -DWARMUP_HEAT=0 -w"
$CC -fno-builtin -c "$H/mini-libc.c" -o "$OUT/mini-libc.o"
$CC -c "$H/crt0.S" -o "$OUT/crt0.o"
$CC -fno-builtin -O2 -c "$H/soft-muldiv.c" -o "$OUT/soft-muldiv.o"
$CC -c "$H/boardsupport.c" -I"$H" -o "$OUT/board.o"
$CC -c "$E/support/main.c" -o "$OUT/main.o"
$CC -c "$E/support/beebsc.c" -o "$OUT/beebsc.o"
for d in "$E"/src/*/; do
  b=$(basename "$d")
  objs=""
  for c in "$d"*.c; do o="$OUT/$b.$(basename "$c" .c).o"; $CC -I"$d" -c "$c" -o "$o" && objs="$objs $o"; done
  if ld.lld -T "$H/link.ld" -o "$OUT/$b.elf" "$OUT/crt0.o" "$OUT/main.o" "$OUT/beebsc.o" "$OUT/board.o" $objs "$OUT/mini-libc.o" "$OUT/soft-muldiv.o" 2>"$OUT/$b.ldlog"; then
    echo "built $b"
  else
    echo "skip $b: $(grep -o 'undefined symbol: [^ ]*' "$OUT/$b.ldlog" | sort -u | tr '\n' ' ')"
    rm -f "$OUT/$b.elf"
  fi
done
