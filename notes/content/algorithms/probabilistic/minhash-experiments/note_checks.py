"""Checks the code printed in the note and the numbers its text gives.

Usage: python3 -I note_checks.py DIR      (DIR holds pairs.bin.gz, analysis.json and meta.json; a few seconds)
"""
import json
import os
import random
import sys
from itertools import combinations

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from minhash import candidates, largest_band, phrases, signature  # noqa: E402

DIR = sys.argv[1]


def jaccard(a, b):
    return len(a & b) / len(a | b)


def chance(J, b, r):
    return 1 - (1 - J**r) ** b


def says(what, value, text, digits=2):
    print(f"{what}: {value:.4f}")
    assert round(value, digits) == text, (what, value, text)


# One hash: the two minima agree exactly when the smallest of the union is shared.
a, b = (phrases(f"Sorry you have been blocked from {w} this page") for w in ("opening", "viewing"))
assert (len(a & b), len(a | b)) == (2, 8)
agree = np.mean([signature(a, 256, s) == signature(b, 256, s) for s in range(400)])
says("agreement at J = 0.25 over 102,400 hashes", agree, 0.25)

# Error of the estimate.
says("sd at J = 0.8, k = 256", (0.8 * 0.2 / 256) ** 0.5, 0.025, 3)

# Edits, on made-up texts of 200 different random words.
rnd = random.Random(1)
word = lambda: f"w{rnd.randrange(10**9)}"
rng = np.random.default_rng(1)
errors = []
means = {}
for edits in (1, 5, 10, 15, 25):
    js, gone = [], []
    for t in range(400):
        text = [word() for _ in range(200)]
        other = text[:]
        for p in rnd.sample(range(200), edits):
            other[p] = word()
        x, y = phrases(" ".join(text)), phrases(" ".join(other))
        js.append(jaccard(x, y))
        gone.append(len(x - y))
        if t < 60:
            e = np.mean(signature(x, 256, t) == signature(y, 256, t)) - js[-1]
            errors.append((e, js[-1] * (1 - js[-1]) / 256))
    means[edits] = np.mean(js)
    print(edits, "scattered edits in 200 words: phrases replaced", round(np.mean(gone), 1), "of", len(x), "| mean J", round(means[edits], 3),
          "| found by 14 x 8:", round(np.mean([chance(j, 14, 8) for j in js]), 3),
          "| by 32 x 8:", round(np.mean([chance(j, 32, 8) for j in js]), 3))
says("5 scattered edits", means[5], 0.79)
says("10 scattered edits", means[10], 0.63)
quoted = jaccard(phrases(" ".join(text)), phrases(" ".join(text + [word() for _ in range(1800)])))
says("200 words quoted in 2,000", quoted, 0.10)
print("a quoted text is found by 32 bands of 8 once in", round(1 / chance(quoted, 32, 8)))
errors = np.array(errors)
rmse, theory = np.sqrt((errors[:, 0] ** 2).mean()), np.sqrt(errors[:, 1].mean())
print(f"signature(): mean error {errors[:, 0].mean():.4f}, RMSE {rmse:.4f}, theory {theory:.4f}")
assert abs(rmse / theory - 1) < 0.1

# candidates() against the definition, and its catch against the formula.
pages = []
for _ in range(60):
    text = [word() for _ in range(200)]
    pages.append(text)
    for edits in (2, 5, 9):
        other = text[:]
        for p in rnd.sample(range(200), edits):
            other[p] = word()
        pages.append(other)
sets = [phrases(" ".join(p)) for p in pages]
sigs = [signature(s) for s in sets]
sim = {p: jaccard(sets[p[0]], sets[p[1]]) for p in combinations(range(len(sets)), 2)}
for bands, r in ((64, 4), (32, 8), (16, 16)):
    got = candidates(sigs, bands, r)
    brute = {(i, j) for i, j in sim
             if any((sigs[i][k:k + r] == sigs[j][k:k + r]).all() for k in range(0, bands * r, r))}
    assert got == brute
    near = [p for p, j in sim.items() if j > 0.3]
    print(f"{bands} bands of {r}: found {np.mean([p in got for p in near]):.3f} of {len(near)} similar pairs,",
          f"formula {np.mean([chance(sim[p], bands, r) for p in near]):.3f};",
          f"{sum(sim[p] < 0.1 for p in got)} of {len(sim) - len(near)} others")

# Choosing bands.
assert [largest_band(k, 0.8) for k in (256, 1024, 9000)] == [8, 12, 20]
assert largest_band(256, 0.75) == 7 and 256 // 7 == 36
says("one band of 8 at 0.8", 0.8**8, 0.17)
says("32 bands of 8 at 0.8", chance(0.8, 32, 8), 0.997, 3)
for what, J, bands, r, text in (("0.4", 0.4, 32, 8, 0.02), ("0.6", 0.6, 32, 8, 0.42), ("0.75", 0.75, 32, 8, 0.97),
                               ("0.5", 0.5, 32, 8, 0.12), ("0.75", 0.75, 36, 7, 0.99), ("0.6", 0.6, 36, 7, 0.64),
                               ("0.4", 0.4, 64, 4, 0.81), ("0.75", 0.75, 64, 4, 1.0),
                               ("0.6", 0.6, 85, 12, 0.17), ("0.6", 0.6, 450, 20, 0.02), ("0.6", 0.6, 14, 8, 0.21),
                               ("0.8", 0.8, 14, 8, 0.92), ("0.8", 0.8, 450, 20, 0.99), ("0.75", 0.75, 14, 8, 0.77)):
    says(f"{bands} bands of {r} at {what}", chance(J, bands, r), text)
for bands, r in ((32, 8), (14, 8), (450, 20)):
    t = bands ** (-1 / r)
    says(f"at the threshold {t:.3f} of {bands} x {r}", chance(t, bands, r), 0.6, 1)

# The crawl, as recorded.
meta, crawl = (json.load(open(f"{DIR}/{n}.json")) for n in ("meta", "analysis"))
full = meta["full"]["32x8"]
print("crawl, 32 x 8:", full, "missed", meta["pairsGe08"] - full["candGe08"], "of", meta["pairsGe08"], "| all pairs", meta["allPairs"])
at = crawl["pairs_ge"]
print("pairs between 0.3 and 0.8:", at["0.3"] - at["0.8"])
some, more = (meta["full"][s]["candidates"] for s in ("32x8", "64x4"))
says("millions of candidates from 32 bands of 8", some / 1e6, 1.12)
says("millions of candidates from 64 bands of 4", more / 1e6, 1.16)
says("more of them", more / some - 1, 0.03)
n = int(crawl["median_set"])
print("exact index at 0.8: the rarest", n - -(-n * 8 // 10) + 1, "of", n, "phrases")
# The largest cluster is joined by pairs at 0.8 or more, though not each two of its pages need be one.
# At most: all of them. At least: what is left if every other cluster is complete, and as uneven as it can be.
c = crawl["clusters08"]
pairs = lambda n: n * (n - 1) // 2
top, rest = c["sizes_top"], c["clusters"] - len(c["sizes_top"])
spare = c["docs_in_clusters"] - sum(top) - 2 * rest
others = sum(map(pairs, top[1:])) + rest + (spare // (top[-1] - 2) + 1) * pairs(top[-1])
print("largest cluster:", c["largest"], "pages,", pairs(c["largest"]), "pairs, between", 1 - others / meta["pairsGe08"], "and", pairs(c["largest"]) / meta["pairsGe08"], "of all pairs at 0.8")
