#!/usr/bin/env python3
"""Checks the listings of the false sharing note and the arithmetic in its text.

python3 check.py            (needs gcc; times nothing)
"""
import json, pathlib, re, subprocess, tempfile

here = pathlib.Path(__file__).resolve().parent
bench = here.parent / "false_sharing_bench.c"


def asm(path):
    out = subprocess.run(["gcc", "-O2", "-fcf-protection=none", "-S", "-o", "-", path], check=True, capture_output=True, text=True).stdout
    found = {}
    for name, body in re.findall(r"^(\w+):\n(.*?)\n\t\.size\t", out, re.S | re.M):
        found[name] = [re.sub(r"\s+", " ", l.strip()) for l in body.split("\n") if not re.match(r"\s*\.", l) and l.strip()]
    return found


loops, whole = asm(here / "loops.c"), asm(bench)
# The same instructions touch memory in the listing and in the program that was timed.
memory = lambda code: [i for i in code if "(%rdi)" in i]
assert set(memory(loops["add_atomic"])) == {"lock addq $1, (%rdi)"}
assert set(memory(loops["add_volatile"])) == {"movq (%rdi), %rax", "movq %rax, (%rdi)"}
assert set(memory(whole["worker"])) >= set(memory(loops["add_atomic"])) | set(memory(loops["add_volatile"]))
assert loops["add_plain"] == whole["run_plain"] == ["testq %rsi, %rsi", "jle .L1", "addq %rsi, (%rdi)", "ret"] or \
    [i for i in loops["add_plain"] if "jle" not in i] == [i for i in whole["run_plain"] if "jle" not in i] == ["testq %rsi, %rsi", "addq %rsi, (%rdi)", "ret"]
print("loops.c: same memory instructions as false_sharing_bench.c; the plain one has no loop")

main = '''
#include "%s"
#include <assert.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
static char text[100003];
static struct slot slots[4];
static void *work(void *p) {
  long t = (long)p, part = sizeof text / 4;
  count_lines(text + t * part, t == 3 ? (long)sizeof text - 3 * part : part, &slots[t]);
  return 0;
}
int main(void) {
  uint64_t want = 0, got = 0;
  srand(1);
  for (size_t i = 0; i < sizeof text; i++) want += (text[i] = rand() %% 40 ? 'x' : '\\n') == '\\n';
  pthread_t th[4];
  for (long t = 0; t < 4; t++) pthread_create(&th[t], 0, work, (void *)t);
  for (int t = 0; t < 4; t++) { pthread_join(th[t], 0); got += slots[t].n; }
  assert(got == want && sizeof slots == 256 && (uintptr_t)slots %% 64 == 0);
  return 0;
}
''' % (here / "count_lines.c")
with tempfile.TemporaryDirectory() as d:
    (pathlib.Path(d) / "m.c").write_text(main)
    subprocess.run(["gcc", "-O2", "-pthread", "-o", f"{d}/m", f"{d}/m.c"], check=True)
    subprocess.run([f"{d}/m"], check=True)
print("count_lines.c: four threads agree with a plain count; four slots are 256 bytes on a 64-byte boundary")

r = json.loads((here.parent / "false_sharing_results.json").read_text())
med = lambda key, f="wall": r["sweep"][key][f]["median"]
packed, own = med("atomic/4/8"), med("atomic/4/64")
print(f"atomic, 4 threads: {packed:.1f} packed, {own:.1f} apart, share spent waiting {1 - own / packed:.0%}")
print(f"stride 32: {med('atomic/4/32'):.1f}; two threads packed: {med('atomic/2/8'):.1f}")
pairs = [v["median"] for v in r["pingpong_ns_one_way"].values()]
together = packed / 4
print(f"one increment finishes every {together:.1f} ns; a handoff takes {min(pairs):.0f} to {max(pairs):.0f} ns")
print("increments per stay, if a move takes T: " + ", ".join(f"T={T} -> {T / (together - own):.1f}" for T in (60, 92, 105, 118)))
slow, fast = med("reader/2/32", "others"), med("reader/4/64", "others")
print(f"readers at stride 32: one slow and two fast would average {(slow + 2 * fast) / 3:.2f}; measured {med('reader/4/32', 'others'):.2f}")
