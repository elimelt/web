"""Every number on the page about the birthday problem, except those of the chain (chain.py).

git clone --bare --filter=tree:0 --single-branch --branch v2.56.1 https://github.com/git/git git.git
curl -O https://raw.githubusercontent.com/fivethirtyeight/data/master/births/US_births_2000-2014_SSA.csv
python3 birthday.py git.git US_births_2000-2014_SSA.csv > birthday.txt      (under a minute)

The clone holds only the commits (40 MB). The births are the Social Security
Administration's, published by FiveThirtyEight under CC BY 4.0.
"""
import csv
import json
import math
import random
import re
import subprocess
import sys
from collections import Counter
from fractions import Fraction
from math import comb, exp, expm1, log, log1p, log2, pi, sqrt

import numpy as np

REPO, BIRTHS = sys.argv[1:3]


def head(text):
    print(f"\n== {text}")


def pairs(n):
    return n * (n - 1) // 2


def matching_pairs(items):
    return sum(pairs(c) for c in Counter(items).values())


def none_equal(n, N):
    """Exact chance that n draws from N equally likely values all differ."""
    p = Fraction(1)
    for i in range(n):
        p *= Fraction(N - i, N)
    return p


def none_equal_float(n, N):
    return exp(sum(log1p(-i / N) for i in range(n)))


# ---------------------------------------------------------------- Git's rule
def git_digits(count):
    """odb_find_abbrev_len in Git 2.56.1: msb(count) + 1, halved, rounded up, at least 7."""
    return max(7, (count.bit_length() + 1) // 2)


head("Git's starting length, and the average number of equal pairs when all n objects are cut to it")
last = None
for b in range(13, 27):
    for n in (2 ** (b - 1), 2**b - 1):
        d = git_digits(n)
        print(f"n = {n:>10,}  digits {d:>2}  pairs/16^d = {pairs(n) / 16**d:.4f}  1-e^-mu = {-expm1(-pairs(n) / 16**d):.4f}")
lows = [pairs(2 ** (b - 1)) / 16 ** git_digits(2 ** (b - 1)) for b in range(15, 40)]
highs = [pairs(2**b - 1) / 16 ** git_digits(2**b - 1) for b in range(15, 40)]
print("for n from 16,384 up: between", min(lows), "and", max(highs), " (1/32 =", 1 / 32, ")")

# ------------------------------------------------------------ bounds and 23
head("Birthdays: exact, and 1-e^-mu <= P <= mu, for N = 365")
for n in (10, 20, 22, 23, 24, 30, 41, 57):
    mu = pairs(n) / 365
    p = 1 - none_equal(n, 365)
    assert 1 - exp(-mu) <= p <= mu
    print(f"n = {n}: pairs {pairs(n)}, mu {mu:.6f}, lower {1 - exp(-mu):.8f}, exact {float(p):.6f}, upper {mu:.4f}")
print("ln 2 =", log(2), " 253/365 =", 253 / 365, " 365 ln 2 =", 365 * log(2))
for N in (2, 3, 10, 365, 4096):
    for n in range(2, min(N, 400) + 2):
        mu = pairs(n) / N
        p = 1 - none_equal_float(n, N) if n <= N else 1.0
        assert 1 - exp(-mu) <= p + 1e-12 and p <= mu + 1e-12
print("both bounds hold for every n up to N+1 for N = 2, 3, 10, 365 and up to 400 for 4096")

# --------------------------------------------------------------- Git's commits
names = subprocess.run(["git", "-C", REPO, "rev-list", "v2.56.1"], capture_output=True, text=True, check=True).stdout.split()[::-1]
n = len(names)
head(f"Git's own history up to v2.56.1: {n:,} commits, {pairs(n):,} pairs, git_digits = {git_digits(n)}")
print("digits   mu = pairs/16^d   sd = sqrt(mu(1-1/N))   found   (found-mu)/sd   commits that share their short name")
for d in range(3, 11):
    N = 16**d
    mu = pairs(n) / N
    short = [x[:d] for x in names]
    c = Counter(short)
    sd = sqrt(mu * (1 - 1 / N))
    print(f"{d:>2}  {mu:>14,.3f}  {sd:>10,.3f}  {matching_pairs(short):>9,}  {(matching_pairs(short) - mu) / sd:>6.2f}  {sum(v for v in c.values() if v > 1):>7,}")
N = 16**8
none = none_equal_float(n, N)
one = pairs(n) / N * none_equal_float(n - 1, N)  # choose the equal pair; then n-1 different names
print(f"8 digits: chance of two or more equal pairs {1 - none - one:.4f}")
c = Counter(x[:7] for x in names)
twins = sorted(k for k, v in c.items() if v > 1)
print("7-digit names that two commits share:", " ".join(twins))
messages = subprocess.run(["git", "-C", REPO, "log", "v2.56.1", "--format=%x00%H %cs %B"], capture_output=True, check=True).stdout.decode("utf8", "replace")
for entry in messages.split("\0")[1:]:
    commit, day, text = entry.split(" ", 2)
    for t in twins:
        if re.search(rf"(?<![0-9a-f]){t}(?![0-9a-f])", text):
            print(f"{t} is quoted in the message of {commit} ({day}); commits with that name:")
            for y in (x for x in names if x[:7] == t):
                print("   ", subprocess.run(["git", "-C", REPO, "log", "-1", "--format=%H %cs %s", y], capture_output=True, text=True, check=True).stdout.strip())
first = {}
for i, x in enumerate(names):
    if x[:7] in first:
        a, b = names[first[x[:7]]], x
        when = [subprocess.run(["git", "-C", REPO, "log", "-1", "--format=%cs", y], capture_output=True, text=True, check=True).stdout.strip() for y in (a, b)]
        print(f"first repeat of 7 digits: commit number {i + 1:,}: {a} {when[0]} and {b} {when[1]}")
        break
    first[x[:7]] = i
s = sorted(names)
common = lambda a, b: next(i for i in range(40) if a[i] != b[i])
longest = max((common(a, b), a, b) for a, b in zip(s, s[1:]))
print("two commits that agree longest:", longest, "so all are unique at", longest[0] + 1)

head("Git's commits cut into runs that end at the first repeated name")
for d in (2, 3):
    N = 16**d
    waits, seen = [], set()
    for x in names:
        if x[:d] in seen:
            waits.append(len(seen) + 1)
            seen = set()
        else:
            seen.add(x[:d])
    p, mean = 1.0, 0.0
    half = None
    for k in range(N + 1):
        mean += p  # P(T > k)
        if half is None and p <= 0.5:
            half = k
        p *= (N - k) / N
    w = np.array(waits)
    print(f"{d} digits: {len(w):,} runs, average {w.mean():.3f} +- {w.std(ddof=1) / sqrt(len(w)):.3f}, median {np.median(w)}, 5% to 95%: {np.percentile(w, 5)} to {np.percentile(w, 95)}; exact average {mean:.3f}, half by {half}; sqrt(pi N/2) = {sqrt(pi * N / 2):.3f}")

# ----------------------------------------------------------------- first match
head("Average number of items up to and including the first repeat")
for N in (2, 16, 365, 256, 4096, 16**4, 16**5, 16**6):
    p, mean, k = 1.0, 0.0, 0
    while p > 1e-18 and k <= N:
        mean += p
        p *= (N - k) / N
        k += 1
    print(f"N = {N:>10,}: exact {mean:.5f}   sqrt(pi N/2) = {sqrt(pi * N / 2):.5f}   difference {mean - sqrt(pi * N / 2):.5f}   divided by sqrt N: {mean / sqrt(N):.5f}")
print("sqrt(pi/2) =", sqrt(pi / 2), " sqrt(2 ln 2) =", sqrt(2 * log(2)))
for N in (365, 4096, 10**6):
    f = sum(exp(-k * (k - 1) / (2 * N)) for k in range(0, N + 1))
    print(f"N = {N}: the sum of e^(-k(k-1)/2N) is {f:.4f}, below 2 + sqrt(pi N/2) = {2 + sqrt(pi * N / 2):.4f}")
x = np.linspace(1e-9, 0.68, 100001)
assert (np.log1p(-x) >= -x - x * x).all()
print("1 - x >= e^(-x-x^2) checked for 0 < x <= 0.68")

# -------------------------------------------------------------- one or any pair
head("Any two, or this one")
print("2^48 tries in 6 hours is", f"{2**48 / 6 / 3600:.3g}", "a second; 1.25 * 2^24 =", f"{sqrt(pi / 2) * 2**24:,.0f}")
print("2^48 =", f"{2**48:,}", " 2^24 =", f"{2**24:,}")

# --------------------------------------------------------------------- lengths
head("How many random IDs until the chance of a repeat is p")


def items_for(N, p):
    """Smallest n with chance >= p. From -ln(1-p) = n(n-1)/2N + sum i^2/2N^2 + ..., inverted by Newton in floats when N is huge."""
    target = -log1p(-p)
    lo, hi = 1, 4 * math.isqrt(int(N * max(target, 1e-12)) + 1) + 4

    def lnnone(n):
        # -ln prod (1-i/N) = S1/N + S2/2N^2 + S3/3N^3 + ..., where Sj is the sum of i^j for i < n
        m = n - 1
        s1 = m * (m + 1) // 2
        s2 = m * (m + 1) * (2 * m + 1) // 6
        s3 = s1 * s1
        return s1 / N + s2 / (2 * N * N) + s3 / (3 * N**3)

    while lo < hi:
        mid = (lo + hi) // 2
        if lnnone(mid) >= target:
            hi = mid
        else:
            lo = mid + 1
    return lo


for p in (1e-6, 0.5):
    assert items_for(365, 0.5) == 23
print("bits        one in a million        one half       sqrt(2pN)   sqrt(2 ln2 N)")
for bits in (32, 48, 53, 63, 64, 122, 128, 160, 256):
    N = 2**bits
    a, b = items_for(N, 1e-6), items_for(N, 0.5)
    print(f"{bits:>4}  {a:>14,} = {a:.3g}   {b:.3g}   {sqrt(2e-6 * N):.4g}   {sqrt(2 * log(2) * N):.4g}")
print("exact by product, 32 bits:", next(k for k, v in enumerate(np.cumsum(np.log1p(-np.arange(200000) / 2.0**32)), 1) if v <= -log(2)))
print("bits per factor of ten in n:", 2 * log2(10), " per factor of ten in p:", log2(10))
print("bits for n = 1e9, p = 1e-6:", 2 * log2(1e9) + log2(1e6) - 1, "  n = 1e12:", 2 * log2(1e12) + log2(1e6) - 1)
for what, k, tables in (("one table, 100 million rows", 10**8, 1), ("one table, a billion rows", 10**9, 1), ("a million tables of a million rows, each on its own", 10**6, 10**6), ("the same rows in one table", 10**12, 1)):
    mu = tables * pairs(k) / 2**64
    print(f"64 bits, {what}: mu = {mu:.4g}, chance {-expm1(-mu):.4g}, one in {1 / -expm1(-mu):,.0f}")

# --------------------------------------------------------------- unequal values
head("Unequal chances")
DAYS = Counter()
total = Counter()
with open(BIRTHS) as f:
    for row in csv.DictReader(f):
        DAYS[int(row["month"]), int(row["date_of_month"])] += int(row["births"])
tot = sum(DAYS.values())
p = np.array([v / tot for v in DAYS.values()])
print(f"{tot:,} US births 2000-2014 on {len(p)} dates; commonest {max(DAYS, key=DAYS.get)} {max(DAYS.values()):,}, rarest {sorted(DAYS, key=DAYS.get)[:3]} {sorted(DAYS.values())[:3]}")
print(f"sum of squares {np.sum(p * p):.8f}, effective number of days {1 / np.sum(p * p):.2f}")


def none_equal_unequal(n, p):
    """n! times the elementary symmetric polynomial of degree n: exact chance that all differ."""
    e = np.zeros(n + 1)
    e[0] = 1
    for q in p:
        e[1:] = e[1:] + q * e[:-1]
    return e[n] * math.factorial(n)


for m in (22, 23):
    print(f"{m} people: real days {1 - none_equal_unequal(m, p):.5f}, 365 equal days {float(1 - none_equal(m, 365)):.5f}")
rng = np.random.default_rng(1)
worst = 0
for _ in range(2000):
    k = int(rng.integers(2, 12))
    q = rng.dirichlet(np.full(k, rng.choice([0.1, 1, 10])))
    m = int(rng.integers(2, k + 1))
    worst = max(worst, none_equal_unequal(m, q) - none_equal_unequal(m, np.full(k, 1 / k)))
print("2,000 random distributions: none leaves a larger chance of no repeat than the even one; largest excess", worst)
q = np.concatenate([[0.5], np.full(10**5, 0.5 / 10**5)])
m = 10
print(f"half the weight on one value, the rest on 100,000, n = {m}: sum of squares {np.sum(q * q):.4f}, mu {pairs(m) * np.sum(q * q):.3f}, 1-e^-mu {1 - exp(-pairs(m) * np.sum(q * q)):.6f}, exact {1 - none_equal_unequal(m, q):.6f}")


# ------------------------------------------------- spread of the count of equal pairs
def spread(m, p):
    """Standard deviation of the number of equal pairs among m draws. Pairs that share a draw add the second term."""
    q, r = np.sum(p * p), np.sum(p**3)
    return sqrt(pairs(m) * q * (1 - q) + m * (m - 1) * (m - 2) * max(r - q * q, 0))


head("Number of equal pairs when chances are uneven")
for what, p_, m, times in (
    ("65,536 equal values", np.full(65536, 1 / 65536), 3621, 1000),
    ("one value at 1%, a million share the rest", np.concatenate([[0.01], np.full(10**6, 0.99 / 10**6)]), 1414, 1000),
):
    q = np.sum(p_ * p_)
    edges = np.cumsum(p_)
    got = np.array([matching_pairs(np.searchsorted(edges, rng.random(m)).tolist()) for _ in range(times)])
    print(f"{what}: effective number {1 / q:,.0f}; {m:,} draws, mu {pairs(m) * q:.1f}, sd by the formula {spread(m, p_):.1f}, sqrt mu {sqrt(pairs(m) * q):.1f}; {times:,} simulations: mean {got.mean():.1f}, sd {got.std(ddof=1):.1f}")

# ------------------------------------------------------- pairwise, not mutually
head("Pairs of pairs, three items, N = 365")
N = 365
print("P(1=2 and 2=3) = 1/N^2 =", 1 / N**2, " P(1=2, 2=3, 1=3) =", 1 / N**2, "and not", 1 / N**3)

# ------------------------------------------------------- a repeat as a measurement
head("Counting equal pairs measures the effective number of values: 128-bit IDs from a generator seeded with b bits")
r = random.Random(312)
for b, m in ((16, 5000), (24, 50000), (32, 1000000)):
    ids = [random.Random(r.getrandbits(b)).getrandbits(128) for _ in range(m)]
    found = matching_pairs(ids)
    est = pairs(m) / found
    print(f"seed of {b} bits, {m:,} IDs: {found} equal pairs, pairs/found = 2^{log2(est):.2f}, one sd of the count alone: 2^{log2(pairs(m) / (found + sqrt(found))):.2f} to 2^{log2(pairs(m) / (found - sqrt(found))):.2f}")
print("one repeat among 10 million IDs: pairs = 2^", log2(pairs(10**7)), "; with 122 bits mu =", pairs(10**7) / 2**122)
for k in (10**6,):
    print(f"one repeat among {k:,}: 2^{log2(pairs(k)):.2f}")
print("shared primes: 576 devices, 9 primes: pairs of different primes", comb(9, 2))

# --------------------------------------------------------- data for the figure
SIZE, BATCHES = 96, 24
batches = [[x[:3] for x in names[b * SIZE : (b + 1) * SIZE]] for b in range(BATCHES)]
with open("first-commits.txt", "w") as f:
    f.write("\n".join("".join(b) for b in batches) + "\n")
reference = {}
for d in (1, 2, 3):
    first = []
    for b in batches:
        seen = {}
        first.append(None)
        for j, x in enumerate(b):
            if x[:d] in seen:
                first[-1] = [seen[x[:d]] + 1, j + 1]
                break
            seen[x[:d]] = j
    reference[d] = {
        "first": first,
        "matches": [matching_pairs([x[:d] for x in b]) for b in batches],
        "chance": [float(1 - none_equal(k, 16**d)) if k <= 16**d else 1.0 for k in range(1, SIZE + 1)],
    }
with open("figure.json", "w") as f:
    json.dump(reference, f)
head("The states of the figure that the text names")
for k, d in ((20, 2), (40, 2), (80, 3)):
    print(f"{k} commits, {d} digits: {pairs(k):,} pairs, mu {pairs(k) / 16**d:.3f}, chance {float(1 - none_equal(k, 16**d)):.4f}")
head(f"The figure: {BATCHES} batches of {SIZE} commits, from the first commit on")
for d, r in reference.items():
    got = [b[1] for b in r["first"] if b]
    print(f"{d} digits: a match in {len(got)} of {BATCHES}, first at {sorted(got)}; matches in all {sum(r['matches'])}, expected {BATCHES * pairs(SIZE) / 16**d:.1f}")
