"""Checks every number on the page that sums.c doesn't produce.

Run:  python3 check_numbers.py > check_numbers.txt
"""
import math
from decimal import Decimal
from fractions import Fraction as F
from statistics import variance

import numpy as np

from welford import merge, welford

U = 2.0**-53


def near(a, b, rel=0.01):
    assert abs(a - b) <= rel * abs(b), (a, b)
    return a


def store(x, p, emin, top=None):
    """x rounded to p significant bits, ties to even, with subnormals below 2^emin."""
    x = F(x)
    if x == 0:
        return 0.0
    e = math.frexp(float(x))[1] - 1
    unit = F(2) ** (max(e, emin) - p + 1)
    r = float(round(x / unit) * unit)  # Fraction rounds ties to even
    return math.inf if top and r > top else r


print("# spacing")
assert math.ulp(1.0) == 2**-52 == np.finfo(float).eps and math.nextafter(1, 0) == 1 - U
assert 1 + U == 1 and 1 + 3 * U == 1 + 2**-51
assert math.ulp(1e15) == 0.125 and math.ulp(1e16) == 2
assert 2.0**53 + 1 == 2**53 and 2.0**53 + 3 == 2**53 + 4
print("gap at 1:", math.ulp(1.0), " rounding unit:", U)

print("# 0.1 + 0.2")
assert (0.1).hex() == "0x1.999999999999ap-4" and F(0.1) > F(1, 10)
exact = F(0.1) + F(0.2)
below, above = F(0.3), F(math.nextafter(0.3, 1))
assert exact - below == above - exact  # halfway
assert 0.1 + 0.2 == float(above) and int(math.ldexp(0.3, 54)) % 2 == 1
assert math.ulp(0.3) == 2**-54
for v in (0.1, 0.2, 0.3, 0.1 + 0.2):
    print(repr(v), "=", Decimal(v))
assert (0.1 + 0.2) + 0.3 != 0.1 + (0.2 + 0.3)

print("# cancellation")
x = 1e-15
near((1 + x) - 1, 1.11e-15)
near(math.log(1 + x) / x - 1, 0.11)
near(math.exp(x) - 1, 1.11e-15)
near(math.log1p(x), x, 1e-14), near(math.expm1(x), x, 1e-14)
assert math.log(1 + 1e-17) == 0 and math.log1p(1e-17) == 1e-17
print("(1 + 1e-15) - 1 =", (1 + x) - 1)

data = [1e9 + v for v in (4, 7, 13, 16)]
n = len(data)
textbook = (sum(v * v for v in data) - sum(data) ** 2 / n) / (n - 1)
_, mean, m2 = welford(data)
assert variance([4, 7, 13, 16]) == 30 and textbook == 0 and m2 / (n - 1) == 30 and mean == 1e9 + 10
assert merge(welford(data[:1]), welford(data[1:])) == welford(data)
assert math.ulp(1e18) == 128
print("variance of 1e9 + (4, 7, 13, 16):  textbook", textbook, " Welford", m2 / (n - 1))

rng = np.random.default_rng(1)
a = rng.uniform(0, 1, 1000)
b = a * (1 + rng.uniform(-0.5, 1, 1000))
assert all(F(p) - F(q) == F(p - q) for p, q in zip(a.tolist(), b.tolist()))  # within a factor of two
f = rng.standard_normal((1000, 2)).astype(np.float32).tolist()
assert all(F(p) * F(q) == F(p * q) for p, q in f)  # two 24-bit numbers in 53 bits

print("# formats")
for name, (p, emin, top) in {"FP32": (24, -126, 2.0**128), "BF16": (8, -126, 2.0**128), "FP16": (11, -14, 2.0**16), "E5M2": (3, -14, 2.0**16), "E4M3": (4, -6, None)}.items():
    big = 448 if name == "E4M3" else (2 - 2.0 ** (1 - p)) * top / 2
    print(f"{name}: gap at 1 {2.0 ** (1 - p):.3g}, largest {big:.6g}, smallest normal {2.0**emin:.3g}, subnormal {2.0 ** (emin - p + 1):.3g}, whole numbers to {2**p}")
for t, p, emin in ((np.float32, 24, -126), (np.float16, 11, -14)):
    i = np.finfo(t)
    assert float(i.eps) == 2.0 ** (1 - p) and float(i.tiny) == 2.0**emin and float(i.smallest_subnormal) == 2.0 ** (emin - p + 1)
    for v in np.exp(rng.uniform(-20, 10, 2000)):
        assert store(v, p, emin) == float(t(v))
assert near(float(np.finfo(np.float32).max), 3.4e38) and float(np.finfo(np.float16).max) == 65504
assert np.float16(65519) == 65504 and np.isinf(np.float16(65520.0))
print("e^x overflows above", round(math.log(float(np.finfo(np.float32).max)), 1), "in FP32 and", round(math.log(65520), 1), "in FP16")
assert np.float16(1e-8) == 0 and np.float16(3e-8) == np.finfo(np.float16).smallest_subnormal
g = store(1e-8, 8, -126)
print("1e-8 in BF16:", g, f"off by {abs(g / 1e-8 - 1):.2%}")
print("0.1 in BF16:", store(0.1, 8, -126), " in FP16:", store(0.1, 11, -14), " in FP32:", store(0.1, 24, -126))
print("1 + 0.003 in BF16:", store(1.003, 8, -126))

print("# special values")
inf = math.inf
nan = inf - inf
assert nan != nan and not nan < 1 and not nan > 1 and math.isnan(0 * inf)
assert 5e-324 == 2.0**-1074 and math.nextafter(2.0**-1022, 0) > 0
s = sorted([3, nan, 1, 2])
print("sorted([3, nan, 1, 2]) =", s)
