"""Small checks of the note on HyperLogLog and on counting by a quarter of the strip.

python3 few_keys.py > few_keys.txt     (needs numpy, takes a few seconds)
"""
import math
import numpy as np

W = 1 << 64
GOLDEN = 0x9E3779B97F4A7C15


def ertl(reg, p):
    """Ertl's estimator, as in fam.c."""
    m, q = 1 << p, 64 - p
    c = np.bincount(reg, minlength=q + 2)
    def sigma(x):
        if x == 1:
            return math.inf
        y, z, old = 1.0, x, -1.0
        while z != old:
            x *= x
            old, z = z, z + x * y
            y += y
        return z
    assert c[q + 1] == 0  # no saturated register, so tau = 0
    z = 0.0
    for k in range(q, 0, -1):
        z = 0.5 * (z + c[k])
    return 0.5 / math.log(2) * m * m / (z + m * sigma(c[0] / m))


def hll(h, p):
    h = np.asarray(h, dtype=np.uint64)
    rest = h << np.uint64(p)
    top = (rest >> np.uint64(11)).astype(np.float64)
    rank = np.where(top > 0, 53 - np.floor(np.log2(np.maximum(top, 1))), 64 - p)
    low = (top == 0) & (rest > 0)  # only the last 11 bits are set
    rank[low] = [64 - int(v).bit_length() + 1 for v in rest[low]]
    reg = np.zeros(1 << p, dtype=np.int64)
    np.maximum.at(reg, (h >> np.uint64(64 - p)).astype(np.int64), rank.astype(np.int64))
    return ertl(reg, p)


def times(a, n):
    with np.errstate(over="ignore"):
        return np.arange(n, dtype=np.uint64) * np.uint64(a % W)


r = np.random.default_rng(1)
odd = lambda: int(r.integers(0, 1 << 63)) * 2 + 1

a = int(0.618 * W) | 1
print("0..63 times 0.618, by registers:", ", ".join(f"{1 << p}: {hll(times(a, 64), p):.0f}" for p in range(3, 11)))

print("16,384 registers; keys per register, golden ratio, then the median error of 201 random multipliers")
for e in (-4, -2, 0, 2, 4):
    n = int(2 ** (14 + e))
    v = np.array([hll(times(odd(), n), 14) / n for _ in range(201)])
    print(f"  {2.0**e:7.4f}  {hll(times(GOLDEN, n), 14) / n:.2f}  {np.median(abs(v - 1)):.1%}")

even = []
for n in np.geomspace(2**20, 2**21, 150).astype(int):
    g = W // int(n)
    even.append(hll(times(g, n) + np.uint64(int(r.integers(0, g))), 14) / n)
print(f"equal gaps, 16,384 registers: {min(even):.2f} to {max(even):.2f} times the truth")
n = 1 << 22
print(f"multiplier 5 * 2^42 + 1, 2^22 keys: {hll(times(5 * 2**42 + 1, n), 14) / n:,.0f} times the truth")

M, i = 100_000, np.arange(64)
quarter = lambda pos: 4 * (pos % 1 < 0.25).sum(1)
near = lambda c: np.mean(abs(c / 64 - 1) <= 0.1)
c = quarter(np.outer(0.5 + (np.arange(M) + 2**-0.5) / M / 2, i))
print(f"four times the keys in the first quarter: {near(c):.0%} of multipliers within 10%, deviation {c.std():.1f}")
c = quarter(np.outer(r.random(M), i) + r.random((M, 1)))
print(f"  with a random shift: {near(c):.0%}, deviation {c.std():.1f}")
c = quarter(r.random((M, 64)))
print(f"  random points: {near(c):.0%}, deviation {c.std():.1f} (in theory {4 * math.sqrt(64 * 3 / 16):.1f})")
