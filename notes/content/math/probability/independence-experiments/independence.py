"""Every number in the note that shares_test.py doesn't cover. Exact unless it
says otherwise. Run: python3 independence.py > independence.txt"""
from collections import Counter, defaultdict
from fractions import Fraction as F
from itertools import combinations, permutations, product
from pathlib import Path
from statistics import correlation
import random
import re


def independent(joint):
    """joint: {(x, y): chance}. Is it the product of its two margins?"""
    xs, ys = defaultdict(F), defaultdict(F)
    for (x, y), p in joint.items():
        xs[x] += p
        ys[y] += p
    return all(joint.get((x, y), 0) == xs[x] * ys[y] for x in xs for y in ys)


print("== One pixel of the ship: ink with chance 1/4")
for q in (F(1, 2), F(2, 5)):
    ink = F(1, 4)
    joint = {(m, m ^ k): (ink if m else 1 - ink) * (q if k else 1 - q) for m in (0, 1) for k in (0, 1)}
    after = {c: joint[1, c] / (joint[0, c] + joint[1, c]) for c in (1, 0)}
    print(f"pad bit is 1 with chance {q}: cipher ink {joint[0, 1] + joint[1, 1]}, "
          f"picture ink after cipher ink {after[1]} = {float(after[1]):.3f}, after cipher paper {after[0]} = {float(after[0]):.3f}, independent {independent(joint)}")

# The figure counts one pad on the fixed ship, 384 pixels of ink and 1,152 of paper.
rng, shares = random.Random(4), []
for _ in range(4000):
    kept, turned = rng.getrandbits(384).bit_count(), rng.getrandbits(1152).bit_count()
    shares.append(kept / (kept + turned))
mean = sum(shares) / len(shares)
print(f"figure, fair pad, 4,000 pads simulated: picture ink where the cipher is ink averages {mean:.4f}, "
      f"spread (standard deviation) {(sum((s - mean) ** 2 for s in shares) / len(shares)) ** 0.5:.4f}")

model = (Path(__file__).resolve().parents[4] / "src/figures/math/probability/independence/pad-picture/model.ts").read_text()
ship = [[int(c == "#") for c in row] for row in re.search(r"SHIP = read\(`(.*?)`", model, re.S)[1].split()]


def blur(picture):
    """Each pixel becomes the average of the 5 by 5 block around it, less at the edge."""
    rows, columns = len(picture), len(picture[0])
    near = lambda i, n: range(max(0, i - 2), min(n, i + 3))
    return [sum(picture[b][a] for b in near(y, rows) for a in near(x, columns)) / (len(near(y, rows)) * len(near(x, columns)))
            for y in range(rows) for x in range(columns)]


flat = [v for row in ship for v in row]
for q in (0.2, 0.4, 0.5):
    found = [correlation(blur([[v ^ (rng.random() < q) for v in row] for row in ship]), flat) for _ in range(50)]
    print(f"blurred cipher against the ship, pad bit 1 with chance {q}: correlation {sum(found) / 50:.2f} on average over 50 pads, from {min(found):.2f} to {max(found):.2f}")

print("\n== Two pixels, each ink with chance 1/4, under one fair pad bit")
two = Counter()
given = {0: Counter(), 1: Counter()}
for a, b, k in product((0, 1), repeat=3):
    p = (F(1, 4) if a else F(3, 4)) * (F(1, 4) if b else F(3, 4))
    two[a ^ k, b ^ k] += p / 2
    given[k][a ^ k, b ^ k] += p
print("ciphers agree with chance", two[0, 0] + two[1, 1], "| each fair:", two[1, 0] + two[1, 1], two[0, 1] + two[1, 1])
print("independent:", independent(two), "| given the pad bit:", independent(given[0]), independent(given[1]))

print("\n== Whole messages of 3 bits, 300 random uneven distributions, fair pad")
rng = random.Random(312)
for _ in range(300):
    w = [rng.choice([0, 0, 1, 2, 7, 40]) for _ in range(8)]
    w[rng.randrange(8)] += 1
    joint = Counter()
    for m, k in product(range(8), repeat=2):
        joint[m, m ^ k] += F(w[m], sum(w)) * F(1, 8)
    assert independent(joint)
    # Two messages of 2 bits, dependent on each other, under one pad.
    w = [rng.choice([0, 1, 5, 20]) for _ in range(16)]
    w[rng.randrange(16)] += 1
    first, second, both = Counter(), Counter(), defaultdict(Counter)
    for m1, m2, k in product(range(4), repeat=3):
        p = F(w[4 * m1 + m2], sum(w)) * F(1, 4)
        c1, c2 = m1 ^ k, m2 ^ k
        first[(m1, m2), c1] += p
        second[(m1, m2), c2] += p
        both[c1, c2][m1, m2] += p
    # Each cipher against the pair (M1, M2), which is more than against each picture.
    assert independent(first) and independent(second)
    # The two ciphers say what m1 ^ m2 says, and nothing else.
    diff = defaultdict(Counter)
    for m1, m2 in product(range(4), repeat=2):
        diff[m1 ^ m2][m1, m2] += F(w[4 * m1 + m2], sum(w))
    for (c1, c2), row in both.items():
        a, b = sum(row.values()), sum(diff[c1 ^ c2].values())
        assert all((row[m] / a if a else 0) == (diff[c1 ^ c2][m] / b if b else 0) for m in row)
print("cipher independent of message in all; two ciphers under one pad leave the odds that m1 XOR m2 leaves, in all")

print("\n== Ciphers for 4 messages: a table of what each key does to each message")
perms = list(permutations(range(4)))  # a key must be undoable, so it permutes
for keys in (1, 2, 3, 4):
    perfect = 0
    for table in product(range(24), repeat=keys):
        # Equally likely keys: perfect if each message reaches each cipher equally often.
        rows = [Counter(perms[t][m] for t in table) for m in range(4)]
        perfect += all(r == rows[0] for r in rows)
    print(f"{keys} keys: {perfect:,} of {24**keys:,} tables are perfectly secret")

print("\n== One bit of key for a message that is only ever 000 or 111")
joint = Counter()
for m, k in product((0b000, 0b111), repeat=2):
    joint[m, m ^ k] += F(1, 2) * (F(9, 10) if m else F(1, 10))
print("independent:", independent(joint))

print("\n== Adding modulo 5 in place of XOR, message chances 1/2, 1/3, 1/6, 0, 0")
joint = Counter()
for m, k in product(range(5), repeat=2):
    joint[m, (m + k) % 5] += [F(1, 2), F(1, 3), F(1, 6), F(0), F(0)][m] * F(1, 5)
print("independent:", independent(joint))

print("\n== k fair bits, XORed over every non-empty subset")
for k in (2, 3, 4, 5):
    subsets = range(1, 2**k)
    runs = [[bin(s & r).count("1") % 2 for s in subsets] for r in range(2**k)]
    for i, j in combinations(range(len(subsets)), 2):
        assert Counter((row[i], row[j]) for row in runs) == {p: 2**k // 4 for p in product((0, 1), repeat=2)}
    print(f"k = {k}: {len(subsets)} bits, every pair fair and independent; all of them 1 at once: {sum(all(r) for r in runs)} runs")

print("\n== Von Neumann's fair bit")
for p in (F(1, 2), F(9, 10)):
    unequal = 2 * p * (1 - p)
    print(f"heads {p}: a pair gives a bit with chance {unequal}, {2 / unequal} = {float(2 / unequal):.1f} flips per bit")
# A coin that repeats its last side with chance 9/10. Chance that the next bit
# starts with the side the last flip showed: a = same*turn + same^2 a + turn*same (1 - a)
same, turn = F(9, 10), F(1, 10)
a = (same * turn + turn * same) / (1 - same * same + turn * same)
print("sticky coin: the next bit differs from the last one with chance", a, f"= {float(a):.3f}")
rng, out = random.Random(7), []
side = rng.random() < 0.5  # a fair start
while len(out) < 200_000:
    pair = []
    for _ in range(2):
        side ^= rng.random() < 0.1
        pair.append(side)
    if pair[0] != pair[1]:
        out.append(pair[0])
differ = sum(x != y for x, y in zip(out, out[1:])) / (len(out) - 1)
print(f"  simulated, 200,000 bits: ones {sum(out) / len(out):.4f}, neighbours differ {differ:.4f} (standard error about 0.0011)")
