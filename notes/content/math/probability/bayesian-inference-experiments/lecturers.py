"""Ranking by few ratings: lecturers at ETH Zurich, rated 1 to 5 by students.

python3 lecturers.py InstEval.csv > lecturers.txt      (about a minute)

The data set is InstEval from the R package lme4, 73,421 ratings of 1,128
anonymous lecturers, as a CSV file from
https://github.com/vincentarelbundock/Rdatasets (csv/lme4/InstEval.csv).
A rating counts as good if it is a 4 or a 5. For every lecturer with 55 ratings
or more, five are picked at random and the rest are kept as the answer.
"""

import csv
import sys
from collections import defaultdict

import numpy as np
from scipy.optimize import minimize
from scipy.special import betaln

FEW, LEAST, SPLITS = 5, 55, 200

ratings = defaultdict(list)
with open(sys.argv[1]) as f:
    for row in csv.DictReader(f):
        ratings[row["d"]].append(int(row["y"]) >= 4)
print(f"{len(ratings):,} lecturers, {sum(map(len, ratings.values())):,} ratings, good {np.mean(sum(ratings.values(), [])):.3f}")
good = np.array([sum(v) for v in ratings.values() if len(v) >= LEAST])
total = np.array([len(v) for v in ratings.values() if len(v) >= LEAST])
print(f"{len(good)} have {LEAST} or more; middle half of their shares: {np.quantile(good / total, [0.25, 0.75]).round(3)}")

rng = np.random.default_rng(312)
rows, errors, fits = [], [], []
for _ in range(SPLITS):
    k = rng.hypergeometric(good, total - good, FEW)
    later = (good - k) / (total - FEW)

    # The two numbers of the shared prior: those under which these counts are likeliest.
    def cost(t):
        a, b = np.exp(t)
        return -(betaln(a + k, b + FEW - k) - betaln(a, b)).sum()

    a, b = np.exp(minimize(cost, [1.0, 1.0], method="Nelder-Mead").x)
    belief = (a + k) / (a + b + FEW)
    fits.append((a, b))
    errors.append([np.sqrt(np.mean((g - later) ** 2)) for g in (k / FEW, np.full(len(k), k.mean() / FEW), belief)])
    rows.append([[(k == j).sum(), belief[k == j].mean() if (k == j).any() else np.nan, later[k == j].mean() if (k == j).any() else np.nan] for j in range(FEW + 1)])

fits = np.array(fits)
print(f"{SPLITS} random choices of the five; averages, with the spread over choices")
print(f"prior: a {fits[:, 0].mean():.2f} ± {fits[:, 0].std():.2f}, b {fits[:, 1].mean():.2f} ± {fits[:, 1].std():.2f}, a+b {fits.sum(1).mean():.1f} ± {fits.sum(1).std():.1f}, mean {(fits[:, 0] / fits.sum(1)).mean():.3f}")
print("good of 5   lecturers   belief's average   share good later")
for j, r in enumerate(np.nanmean(np.array(rows), axis=0)):
    print(f"{j}           {r[0]:6.1f}      {100 * r[1]:5.1f}%             {100 * r[2]:5.1f}%")
e = np.array(errors)
for name, col in zip(("own share", "everyone's share", "belief's average"), e.T):
    print(f"typical miss (root mean square) of the later share by {name}: {100 * col.mean():.1f} ± {100 * col.std():.1f} points")
