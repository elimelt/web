"""Every number in the note. Run: python3 check.py > results.txt (about a minute)."""
import os
import random
import subprocess
import tempfile
from collections import Counter
from fractions import Fraction
from math import isqrt

M = 2**64 - 1
GOLDEN = 0x9E3779B97F4A7C15
SPARSE = 0x9E37FFFFFFFC0001  # Linux 4.5
HERE = os.path.dirname(os.path.abspath(__file__))


def is_prime(n):
    """Miller-Rabin with the first 12 primes, exact below 3.3e24."""
    small = (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37)
    if n < 2 or any(n % p == 0 for p in small):
        return n in small
    d, s = n - 1, 0
    while d % 2 == 0:
        d, s = d // 2, s + 1
    for a in small:
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(s - 1):
            x = x * x % n
            if x == n - 1:
                break
        else:
            return False
    return True


def quotients(a, b, most=100):
    out = []
    while b and len(out) < most:
        out.append(a // b)
        a, b = b, a % b
    return out


def filled(mult, keys, bits=10, low=False):
    """Slots used, and keys in the fullest one."""
    if low:
        c = Counter(k * mult & (1 << bits) - 1 for k in keys)
    else:
        c = Counter((k * mult & M) >> (64 - bits) for k in keys)
    return len(c), max(c.values())


print("# The constant: 2^w / phi = 2^w (sqrt 5 - 1) / 2, in exact integers")
for w in (16, 32, 64):
    wide = (isqrt(5 * 4 ** (w + 20)) - 2 ** (w + 20)) // 2  # times 2^20
    whole, rest = divmod(wide, 2**20)
    print(f"{w}: {whole} + {rest / 2**20:.3f} = {whole:#x} {'odd' if whole % 2 else 'even'}; 2^w minus it {2**w - whole:#x}")
    below = next(p for p in range(whole, 0, -1) if is_prime(p))
    above = next(p for p in range(whole, 2 * whole) if is_prime(p))
    print(f"    primes around it: {below:#x} (-{whole - below}), {above:#x} (+{above - whole})")
print("0x9e3779b1 is prime:", is_prime(0x9E3779B1))

print("\n# Quotients of the continued fraction")
for name, a, b in (("golden, 64 bits", GOLDEN, 2**64), ("golden, 32 bits", 0x9E3779B9, 2**32), ("0x9e3779b1", 0x9E3779B1, 2**32),
                   ("pi - 3", 14159265358979323846, 10**20), ("golden times 8", GOLDEN * 8 & M, 2**64),
                   ("golden times 10,946", GOLDEN * 10946 & M, 2**64), ("sparse times 4,096", SPARSE * 4096 & M, 2**64)):
    print(f"{name}: {a / b:.12f} {quotients(a, b, 50)}")

for name, a, b in (("64 bits", GOLDEN, 2**64), ("32 bits", 0x9E3779B9, 2**32)):
    ones = next(i for i, q in enumerate(quotients(a, b)[1:]) if q != 1)
    before, now = 0, 1
    for _ in range(ones):
        before, now = now, before + now
    print(f"{name}: {ones} ones in a row, spacing as with the exact ratio up to {now + before:,} keys")

print("\n# An odd constant is a bijection; its inverse undoes it")
back = pow(GOLDEN, -1, 2**64)
print(hex(back), all((k * GOLDEN & M) * back & M == k for k in (0, 1, 12345, M)))
for bits in (8, 12):
    assert len({k * GOLDEN & (1 << bits) - 1 for k in range(1 << bits)}) == 1 << bits

print("\n# slot.c, keys 1 to 8 in 8 slots")
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["gcc", "-O2", "-Wall", "-o", f"{tmp}/slot", f"{HERE}/slot.c"], check=True)
    out = subprocess.run([f"{tmp}/slot"], capture_output=True, text=True, check=True).stdout
print(out.strip())
assert [int(x) for x in out.split()] == [(k * GOLDEN & M) >> 61 for k in range(1, 9)]

print("\n# 1,024 keys, 1,024 slots: slots used, keys in the fullest")
print(f"a random function uses {1024 * (1 - (1 - 1 / 1024) ** 1024):.0f} on average")
for step in (1, 8, 16, 4096, 10946):
    keys = range(0, step * 1024, step)
    print(f"multiples of {step}: golden {filled(GOLDEN, keys)}, golden low bits {filled(GOLDEN, keys, low=True)}, "
          f"sparse {filled(SPARSE, keys)}, sparse low bits {filled(SPARSE, keys, low=True)}")
rng = random.Random(1)
used = [filled(GOLDEN, range(s, s + 1024)) for s in (rng.getrandbits(62) for _ in range(2000))]
print("consecutive from 2,000 random starts: used", min(u for u, _ in used), "to", max(u for u, _ in used), "fullest", max(m for _, m in used))
used = sorted(filled(rng.getrandbits(64) | 1, range(1024)) for _ in range(5000))
print("consecutive, 5,000 random odd constants: median", used[2500][0], "fifth percentile", used[250][0], "share above golden", sum(u > 897 for u, _ in used) / 5000)

print("\n# Strides 1 to 5,000: quartiles of the slots used")
quart = lambda xs: [sorted(xs)[len(xs) * q // 4] for q in (1, 2, 3)]
print("golden", quart([filled(GOLDEN, range(0, d * 1024, d))[0] for d in range(1, 5001)]))
for _ in range(3):
    a = rng.getrandbits(64) | 1
    print(hex(a), quart([filled(a, range(0, d * 1024, d))[0] for d in range(1, 5001)]))

print("\n# Keys made to collide: multiples of the inverse")
print([hex(j * back & M) for j in range(1, 4)], filled(GOLDEN, [j * back & M for j in range(1024)]))

print("\n# The gap theorem on 300 random fractions, up to 200 keys: every new key")
print("# falls into a longest gap and cuts off a piece as long as a gap that exists")
worst = {}
for trial in range(300):
    theta = Fraction(rng.getrandbits(80) | 1, 2**80)
    points = [Fraction(0), Fraction(1)]
    for n in range(1, 200):
        x = n * theta % 1
        i = next(i for i, p in enumerate(points) if p > x)
        gaps = {b - a for a, b in zip(points, points[1:])}
        assert len(gaps) <= 3 and points[i] - points[i - 1] == max(gaps)
        assert len(gaps) == 1 or {x - points[i - 1], points[i] - x} & gaps
        points.insert(i, x)
print("holds")


def cuts(theta, keys):
    """The worst ratio of the two parts of a cut, and of the longest to the shortest gap."""
    points, uneven, spread = [0, 1], 0, 0
    for n in range(1, keys):
        x = n * theta % 1
        i = next(i for i, p in enumerate(points) if p > x)
        a, b = x - points[i - 1], points[i] - x
        uneven = max(uneven, a / b, b / a)
        points.insert(i, x)
        gaps = [q - p for p, q in zip(points, points[1:])]
        spread = max(spread, max(gaps) / min(gaps))
    return float(uneven), float(spread)


for name, theta in (("golden", Fraction(GOLDEN, 2**64)), ("pi - 3", Fraction(14159265358979323846, 10**20))):
    print(name, "worst cut %.3f, worst longest/shortest %.3f" % cuts(theta, 1000))
others = [cuts(Fraction(k, 2000) + Fraction(1, 10**7 + 19), 200)[0] for k in range(1001, 2000)]
print("999 constants between 1/2 and 1, 200 keys: smallest worst cut %.3f, at %.4f" % min((c, (1001 + i) / 2000) for i, c in enumerate(others)))
