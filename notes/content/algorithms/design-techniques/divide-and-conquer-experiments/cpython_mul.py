"""Times CPython's built-in int multiplication against operand size.

CPython multiplies two ints with the schoolbook algorithm when either has at
most KARATSUBA_CUTOFF = 70 internal digits (30 bits each, so 2100 bits) and
with Karatsuba above that (Objects/longobject.c, k_mul). This script times
a * b for two distinct random operands of equal bit length on a geometric
grid of sizes, so the log-log slope can be compared with 2 below the cutoff
and log2(3) ~ 1.585 above it.

    flock /tmp/locks/bench.lock taskset -c 2,3 python3 cpython_mul.py --run 1 > raw/cpython_mul_run1.csv

Each size takes the minimum over 7 repeats of a timed loop of at least 20 ms,
after one untimed warm-up loop. Operands are drawn from random.Random(seed),
with the top bit set so the bit length is exact; a != b, so the squaring
path (KARATSUBA_SQUARE_CUTOFF) is never taken.
"""
import argparse
import platform
import random
import sys
import time

p = argparse.ArgumentParser()
p.add_argument("--run", type=int, default=1, help="run index, also the seed offset")
p.add_argument("--min-bits", type=int, default=64)
p.add_argument("--max-bits", type=int, default=1 << 21)
p.add_argument("--per-octave", type=int, default=4)
args = p.parse_args()

rng = random.Random(1000 + args.run)
REPEATS = 7
MIN_LOOP = 0.02


def operand(bits):
    return rng.getrandbits(bits) | (1 << (bits - 1)) | 1


def time_mul(a, b):
    n = 1
    while True:  # find a loop count that takes at least MIN_LOOP seconds
        t0 = time.perf_counter()
        for _ in range(n):
            a * b
        dt = time.perf_counter() - t0
        if dt >= MIN_LOOP:
            break
        n *= 2
    best = dt / n
    for _ in range(REPEATS):
        t0 = time.perf_counter()
        for _ in range(n):
            a * b
        best = min(best, (time.perf_counter() - t0) / n)
    return best


sizes = []
k = 0
while True:
    bits = round(args.min_bits * 2 ** (k / args.per_octave))
    if bits > args.max_bits:
        break
    sizes.append(bits)
    k += 1

print(f"# python {platform.python_version()} {platform.machine()} digit_bits={sys.int_info.bits_per_digit} run={args.run}")
print("bits,digits,seconds")
for bits in sizes:
    a, b = operand(bits), operand(bits)
    assert a != b
    digits = -(-bits // sys.int_info.bits_per_digit)
    print(f"{bits},{digits},{time_mul(a, b):.6e}", flush=True)
