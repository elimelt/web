"""Takes the one drawing the page shows out of bpr_pushes.py's 400.

Listed: drawings of seed 0 whose count for half the push is the median of the
400 and in which a held-out book is among the six hardest. The page shows number 0,
chosen by hand because the reason for its held-out book is easy to see.

Usage: python pick_hundred.py bpr.json [NUMBER OUT]
"""

import json
import sys

import numpy as np

one = json.load(open(sys.argv[1]))[0]
counts = one["draws_half_count"]
middle = int(np.median(counts))
fits = [d for d, n in zip(one["draws"], counts)
        if n == middle and any(k < 6 for k in d["later"])]
print("median", middle, "| middle half", np.percentile(counts, [25, 75]), "|", len(fits), "fit")
if len(sys.argv) > 2:
    d = fits[int(sys.argv[2])]
    keep = {k: d[k] for k in ("book", "read", "others", "push", "titles", "later")}
    json.dump(keep, open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
else:
    for k, d in enumerate(fits):
        print(k, d["book"], "|", d["others"][:4], "|", d["titles"][:6], d["later"], d["push"][:3])
