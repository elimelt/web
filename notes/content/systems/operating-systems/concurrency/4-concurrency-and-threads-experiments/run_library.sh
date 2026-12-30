#!/bin/bash
# Checks the thread library and records what the page says it prints.
#   ./run_library.sh > library.txt      about a minute and a half
# Timings apart, on a quiet machine:  ./yield_cost 2 > yield_cost.jsonl
cd "$(dirname "$0")" || exit 1
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
ulimit -c 0 -v 1000000
fail() { echo "FAILED: $*"; exit 1; }

want="main a1 b1 main a2 b2 main a3 b3 "
for cc in gcc clang; do for o in 0 1 2 3 s; do
  for p in count block clients preempt; do $cc -Wall -Wextra -O$o -o "$B/$p" $p.c swap.S || fail "$cc $p"; done
  [ "$("$B/count")" = "$want" ] || fail "$cc -O$o count"
  "$B/clients" > "$B/out" || fail "$cc -O$o clients"
done; done
echo "count, gcc and clang, -O0 to -O3 and -Os: $want"
cat "$B/out"

echo "== count without push and pop of rbp (gcc -O1 -fno-inline)"
sed '/%rbp$/d' swap.S > "$B/drop.S"
sed 's/top - 8/top - 7/' uthread.c > "$B/uthread.c"; cp count.c "$B"
gcc -O1 -fno-inline -fcf-protection=none -o "$B/drop" "$B/count.c" "$B/drop.S" && timeout 2 "$B/drop" | head -c 200

echo "== block, then block yield"
gcc -O2 -o "$B/block" block.c swap.S; "$B/block"; "$B/block" yield

echo "== preempt"
gcc -O2 -o "$B/preempt" preempt.c swap.S; "$B/preempt"

echo "== a timer that may strike inside yield(): 40 runs of 300 ticks"
race() {
  $1 $2 -o "$B/$3" preempt.c swap.S
  for how in race mask; do
    n=0
    for i in $(seq 40); do timeout 5 "$B/$3" $how | grep -q "^300 ticks" || n=$((n + 1)); done
    echo "$1 $2 $how: $n of 40 died"
  done > "$B/$3.txt"
}
race gcc -O1 r1 & race gcc -O2 r2 & race clang -O2 r3 & wait
cat "$B"/r?.txt
echo "== the same, reading the next stack pointer before run changes"
cp preempt.c swap.S "$B"
sed 's/^  run = me->next;$/  void **to = me->next->sp; __asm__ volatile("" ::: "memory"); run = me->next;/; s/^  swap(&me->sp, run->sp);$/  swap(\&me->sp, to);/' uthread.c > "$B/uthread.c"
cd "$B" || exit 1
race gcc -O1 m1 & race clang -O2 m2 & wait
cat m?.txt
cd - > /dev/null || exit 1

echo "== forged stacks"
gcc -O2 -o "$B/forge" forge.c swap.S && "$B/forge" | cmp - forge.jsonl && echo "same 200 outcomes as forge.jsonl"
gcc --version | head -1; clang --version | head -1; ldd --version | head -1; uname -r
