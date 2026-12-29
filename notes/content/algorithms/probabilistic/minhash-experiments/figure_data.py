"""Data for the note's figures, and the NumPy reference their tests compare with.

Usage: python3 -I figure_data.py DIR OUT      (DIR holds pairs.bin.gz, OUT is src/figures/<note>)

OUT/first-draw/data.json   two short texts, their phrases in the order of two hash functions
OUT/re-wrap/data.json      four recorded pairs of pages: J and 256 agreements, and for each row
                           length the share found among the 100 recorded pairs of each 0.05 bin of J
OUT/re-wrap/reference.json rows of heads for those pairs at every length, counted by NumPy
"""
import gzip
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from minhash import phrases, signature  # noqa: E402

DIR, OUT = sys.argv[1:3]
WIDTHS = range(1, 21)
PAIRS = [1599, 799, 1202, 1200]


def dump(name, value):
    with open(f"{OUT}/{name}", "w") as f:
        json.dump(value, f, separators=(",", ":"))
        f.write("\n")


texts = ["Sorry you have been blocked from opening this page",
         "Sorry you have been blocked from viewing this page"]
a, b = map(phrases, texts)
draws = []
for seed in (0, 1):
    number = {p: int(signature({p}, 1, seed)[0]) for p in a | b}
    order = sorted(number, key=number.get)
    # What each page keeps on its own is the first phrase of its own in this order.
    for page in (a, b):
        assert signature(page, 1, seed)[0] == min(number[p] for p in page)
    draws.append([[round(number[p] / 2**64, 3), p, int(p in a), int(p in b)] for p in order])
dump("first-draw/data.json", {"texts": texts, "draws": draws})

raw = np.frombuffer(gzip.decompress(open(f"{DIR}/pairs.bin.gz", "rb").read()), np.uint8).reshape(-1, 36)
J = raw[:, :4].copy().view("<f4").ravel().astype(float)
heads = np.unpackbits(raw[:, 4:], axis=1, bitorder="little").astype(bool)
bins = np.arange(len(J)) // 100  # the file is sorted by J, with 100 pairs in each 0.05
assert (np.diff(J) >= 0).all() and (np.abs(J - (bins + 0.5) / 20) < 0.02501).all()


def rows(r):
    return heads[:, :256 // r * r].reshape(len(J), -1, r).all(2).sum(1)


count = {r: rows(r) for r in WIDTHS}
dump("re-wrap/data.json", {
    "pairs": {str(i): {"J": round(float(J[i]), 3), "coins": "".join("01"[int(h)] for h in heads[i])} for i in PAIRS},
    "binJ": [round(float(J[bins == q].mean()), 3) for q in range(20)],
    "found": [[int((count[r][bins == q] > 0).sum()) for q in range(20)] for r in WIDTHS],
})
dump("re-wrap/reference.json", {
    "rows": {str(i): [int(count[r][i]) for r in WIDTHS] for i in PAIRS},
    "chance": [[round(float(1 - (1 - (q / 20) ** r) ** (256 // r)), 9) for q in range(21)] for r in WIDTHS],
})
