#!/usr/bin/env bash
# Checks the two programs of the note. Counts and answers only: nothing is timed.
#   ./check.sh          writes check.txt
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
{
  gcc --version | head -n1
  for k in 1 2 10 32; do
    gcc -O2 -Wall -Wextra -Werror -fsanitize=address,undefined -DK=$k "$here/interleave.c" -o "$tmp/i"
    "$tmp/i"
  done
  echo "four_lists.c, the loop at -O2:"
  gcc -O2 -Wall -Wextra -c "$here/four_lists.c" -o "$tmp/f.o"
  objdump -d --no-show-raw-insn "$tmp/f.o" | grep -E '\(%r|jne|jae|jmp|sub|add' 
  echo "mlp_bench.c, chase_4 at -O2:"
  gcc -O2 -std=gnu11 "$here/../mlp_bench.c" -o "$tmp/m"
  objdump -d --no-show-raw-insn "$tmp/m" | awk '/<chase_4>:/{on=1} /^$/{on=0} on' | grep -B1 -A6 'add .*0x1,'
} | tee "$here/check.txt"
