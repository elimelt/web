#!/bin/bash
# Compile the examples, print what GCC made of them (asm.txt), and time them on CPU 2 (times.txt).
set -euo pipefail
cd "$(dirname "$0")"
out=$(mktemp -d)
flags="-fcf-protection=none -fno-stack-protector"  # leaves out endbr64 and the stack check
show() {  # object, functions
  local o=$1; shift
  for f in "$@"; do objdump -d --no-show-raw-insn "$o" | awk -v f="<$f>:" '$2 == f {p = 1} p && /^$/ {exit} p' | grep -vE '\bnop|cs nopw|data16|xchg   %ax,%ax'; echo; done
}
gcc -O2 $flags -c forms.c -o "$out/forms.o"
gcc -O2 $flags -c likely.c -o "$out/likely.o"
gcc -O3 $flags -c forms.c -o "$out/forms3.o"
{
  gcc --version | head -1
  echo "forms.c, -O2 $flags"
  show "$out/forms.o" chain_bare chain_empty chain_memory chain_dropped chain_keep chain_hide chain_2 chain_volatile \
    divide_keep divide_hide fill_bare fill_memory fill_pointer between_bare between_memory between_kept call_noinline call_noipa
  echo "likely.c, -O2 $flags"
  show "$out/likely.o" expect_ok expect_not
  echo "forms.c, -O3 $flags"
  show "$out/forms3.o" sum_after sum_inside
} > asm.txt
gcc -O2 -DMAIN forms.c -o "$out/forms"
gcc -O3 -DMAIN forms.c -o "$out/forms3"
gcc -O2 clocks.c -o "$out/clocks"
for e in 20 40 80; do gcc -O2 -DE=$e fences.c -o "$out/fences$e"; done
{
  date -u +%FT%TZ; uname -r; gcc --version | head -1; uptime
  grep -E -m4 'model name|cpu family|model\s+:|stepping' /proc/cpuinfo
  for i in 1 2 3; do echo; echo "forms.c, -O2"; taskset -c 2 "$out/forms"; done
  echo; echo "forms.c, -O3"; taskset -c 2 "$out/forms3" | tail -2
  for i in 1 2 3; do echo; echo "fences.c"; taskset -c 2 "$out/fences40"; done
  for e in 20 80; do echo; echo "fences.c, $((3 * e)) cycles of earlier work"; taskset -c 2 "$out/fences$e"; done
  for i in 1 2 3; do echo; echo "clocks.c, steal before: $(awk '/^cpu2/ {print $9}' /proc/stat) ticks"; taskset -c 2 "$out/clocks" 10
    echo "steal after: $(awk '/^cpu2/ {print $9}' /proc/stat)"; done
} > times.txt
rm -r "$out"
