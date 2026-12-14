"""Straight-line XDP programs of N ALU instructions, for JIT size and per-instruction run time."""
import random, sys
n = int(sys.argv[1]); rnd = random.Random(1)
ops = ["r{a} += r{b};", "r{a} ^= r{b};", "r{a} *= r{b};", "r{a} <<= 3;", "r{a} -= {k};", "w{a} += w{b};", "r{a} |= r{b};"]
body = "\n".join('"' + rnd.choice(ops).format(a=rnd.randint(1, 5), b=rnd.randint(1, 5), k=rnd.randint(1, 99)) + '"' for _ in range(n))
print(r'''#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
char LICENSE[] SEC("license") = "GPL";
SEC("xdp") int alu(struct xdp_md *ctx) {
  asm volatile("r1 = 1; r2 = 2; r3 = 3; r4 = 4; r5 = 5;"
''' + body + r'''
  ::: "r1", "r2", "r3", "r4", "r5");
  return XDP_PASS;
}''')
