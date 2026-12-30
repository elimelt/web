#!/usr/bin/env bash
# Compile the note's C, print the instructions of both functions and check that they agree.
# Usage: ./check_putget.sh > putget-asm.txt
set -euo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
tmp=$(mktemp -d); trap 'rm -r "$tmp"' EXIT
cat > "$tmp/main.c" <<'C'
#include "putget.c"
#include <stdio.h>
#include <stdlib.h>
int main(void) {
  uint64_t x = 88172645463325252u;
  for (int i = 0; i < 1000000; ++i) {
    struct msg a, b;
    x ^= x << 13; x ^= x >> 7; x ^= x << 17;
    uint32_t len = (uint32_t)x, crc = (uint32_t)(x >> 32);
    if (putget(&a, len, crc) != x || join(&b, len, crc) != x || memcmp(&a, &b, 8)) return 1;
  }
  puts("# putget and join agree on 1000000 random messages, in value and in memory");
}
C
for cc in ${CCS:-gcc clang}; do
  echo "# $("$cc" --version | head -1), -O2"
  "$cc" -O2 -fno-asynchronous-unwind-tables -fcf-protection=none -S -o - "$here/putget.c" |
    grep -vE '^\s*(\.|#)' | sed -E 's/\s*#.*//; s/^\t//; s/\t/ /'
  "$cc" -O2 -I"$here" -o "$tmp/main" "$tmp/main.c" && "$tmp/main"
done
