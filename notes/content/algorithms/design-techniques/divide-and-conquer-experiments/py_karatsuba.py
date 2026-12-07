"""Pure-Python schoolbook and Karatsuba multiplication on digit lists.

Numbers are little-endian lists of base-2**15 digits. Both algorithms run in
the interpreter, so their constant factors are comparable, and the script
measures (1) where Karatsuba starts to beat schoolbook as the operand length
n grows, and (2) how the running time at a fixed n depends on the cutoff c,
the operand length at or below which Karatsuba hands off to schoolbook.

    flock /tmp/locks/bench.lock taskset -c 2,3 python3 py_karatsuba.py --run 1 > raw/py_karatsuba_run1.csv

Every product is checked against Python's own int multiplication. Each time
is the minimum over 5 repeats of a loop of at least 10 ms, with the
garbage collector paused while timing.
"""
import argparse
import gc
import platform
import random
import time

SHIFT = 15
BASE = 1 << SHIFT
MASK = BASE - 1


def school(a, b):
    """Schoolbook product of two normalized digit lists; returns len(a)+len(b) digits."""
    lb = len(b)
    res = [0] * (len(a) + lb)
    for i, ai in enumerate(a):
        if ai == 0:
            continue
        carry = 0
        k = i
        for bj in b:
            t = res[k] + ai * bj + carry
            res[k] = t & MASK
            carry = t >> SHIFT
            k += 1
        res[i + lb] = carry
    return res


def add_carry(x, y):
    """x + y for equal-length digit lists: the low len(x) digits and the carry out."""
    out = [0] * len(x)
    carry = 0
    for i in range(len(x)):
        t = x[i] + y[i] + carry
        out[i] = t & MASK
        carry = t >> SHIFT
    return out, carry


def karatsuba(a, b, cutoff):
    """Product of two digit lists of equal length n; returns 2n digits.

    Three recursive products of n/2 digits. The carry out of a0 + a1 is kept
    outside the recursive call, so the middle product also has n/2 digits.
    """
    n = len(a)
    if n <= cutoff:
        return school(a, b)
    h = n // 2
    m = n - h
    a0, a1, b0, b1 = a[:h] + [0] * (m - h), a[h:], b[:h] + [0] * (m - h), b[h:]
    z0 = karatsuba(a0, b0, cutoff)  # 2m digits (top ones zero when m > h)
    z2 = karatsuba(a1, b1, cutoff)
    sa, ca = add_carry(a0, a1)
    sb, cb = add_carry(b0, b1)
    z1 = karatsuba(sa, sb, cutoff)
    # middle = (a0+a1)(b0+b1) - z0 - z2, as signed digits starting at h
    mid = [z1[i] - z0[i] - z2[i] for i in range(2 * m)] + [0, 0]
    if ca:
        for i in range(m):
            mid[m + i] += sb[i]
    if cb:
        for i in range(m):
            mid[m + i] += sa[i]
    if ca and cb:
        mid[2 * m] += 1
    res = z0[: 2 * h] + z2
    res += [0] * (h + len(mid) - len(res))
    for i, v in enumerate(mid):
        res[h + i] += v
    carry = 0
    for i in range(len(res)):  # normalize; >> floors, so negative digits borrow
        t = res[i] + carry
        res[i] = t & MASK
        carry = t >> SHIFT
    assert carry == 0 and not any(res[2 * n :])
    return res[: 2 * n]


def to_digits(x, n):
    return [(x >> (SHIFT * i)) & MASK for i in range(n)]


def from_digits(d):
    return sum(v << (SHIFT * i) for i, v in enumerate(d))


def timed(fn, *args):
    """Minimum over 5 repeats of the mean time of a loop of at least 10 ms."""
    out = fn(*args)
    loops = 1
    while True:
        t0 = time.perf_counter()
        for _ in range(loops):
            fn(*args)
        if time.perf_counter() - t0 >= 0.01:
            break
        loops *= 2
    gc.collect()
    gc.disable()
    best = float("inf")
    for _ in range(5):
        t0 = time.perf_counter()
        for _ in range(loops):
            fn(*args)
        best = min(best, (time.perf_counter() - t0) / loops)
    gc.enable()
    return best, out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--run", type=int, default=1)
    p.add_argument("--max-log-n", type=int, default=11)
    args = p.parse_args()
    rng = random.Random(2000 + args.run)

    def operands(n):
        x = rng.getrandbits(SHIFT * n) | (1 << (SHIFT * n - 1))
        y = rng.getrandbits(SHIFT * n) | (1 << (SHIFT * n - 1))
        return x, y, to_digits(x, n), to_digits(y, n)

    print(f"# python {platform.python_version()} run={args.run} base=2**{SHIFT}")
    print("experiment,n,cutoff,seconds")
    # (1) schoolbook against Karatsuba with cutoff 1 (recursion to single digits)
    # and cutoff 32, for n = 2, 4, ..., 2**max_log_n digits
    for e in range(1, args.max_log_n + 1):
        n = 1 << e
        x, y, a, b = operands(n)
        for cutoff in (n, 1, 32):  # cutoff n is plain schoolbook
            t, out = timed(karatsuba, a, b, cutoff)
            assert from_digits(out) == x * y
            print(f"size,{n},{cutoff},{t:.6e}", flush=True)
    # (2) cutoff sweep at n = 2**max_log_n digits
    n = 1 << args.max_log_n
    x, y, a, b = operands(n)
    for e in range(0, args.max_log_n + 1):
        cutoff = 1 << e
        t, out = timed(karatsuba, a, b, cutoff)
        assert from_digits(out) == x * y
        print(f"cutoff,{n},{cutoff},{t:.6e}", flush=True)
