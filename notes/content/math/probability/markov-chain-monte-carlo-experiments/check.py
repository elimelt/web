"""Checks behind the note, by other means than runs.mjs.

    python3 check.py moby-dick.txt > check.txt       about a minute and a half

The argument is Project Gutenberg eBook 2701. It writes pairs.json and the pairs.ts of the figure,
then holds decoder.py (the program printed in the note) against exact answers on a small alphabet,
and the shares found by runs.mjs against a second program.
"""
import itertools
import json
import math
import random
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
raw = Path(sys.argv[1]).read_text("latin-1")
raw = raw[raw.index("\n", raw.index("*** START OF THIS")) : raw.index("*** END OF THIS")]
book = " " + re.sub("[^a-z]+", " ", raw.lower()).strip() + " "
seen = Counter(zip(book, book[1:]))
SYMBOLS = " abcdefghijklmnopqrstuvwxyz"
table = [[seen[a, b] for b in SYMBOLS] for a in SYMBOLS]
(HERE / "pairs.json").write_text("[" + ",\n".join(map(json.dumps, table)) + "]\n")
figure = HERE.parents[3] / "src/figures/math/probability/markov-chain-monte-carlo/decoder/pairs.ts"
figure.write_text(
    "// How often each of 27 symbols (a gap, then a to z) follows each other one in Moby-Dick; or, The Whale,\n"
    "// Project Gutenberg eBook 2701, with everything but letters turned into gaps. Written by check.py.\n\n"
    "export const PAIRS: readonly number[] = [\n" + ",\n".join("  " + ", ".join(map(str, r)) for r in table) + ",\n];\n"
)

import decoder  # noqa: E402  (reads the pairs.json just written)
from decoder import LOG, log_chance, read, walk  # noqa: E402

print(f"pairs counted: {sum(map(sum, table)):,}; never seen: {sum(n == 0 for r in table for n in r)} of 729")
print(f"after t: h {math.exp(LOG['th']):.3f}, b 1 in {math.exp(-LOG['tb']):,.0f}")
for a in SYMBOLS:
    assert abs(sum(math.exp(LOG[a + b]) for b in SYMBOLS) - 1) < 1e-12
print(f"26! = {math.factorial(26):.3e}; at a billion keys a second {math.factorial(26) / 1e9 / 31557600:.2e} years")
print(f"random keys with five given letters right: 1 in {26 * 25 * 24 * 23 * 22:,}")

print("\n== Small alphabets, where every key can be scored")
message = "tea at ten a net in a tin ant nest"
alphabet = sorted(set(message) - {" "})
keys = list(itertools.permutations(alphabet))
scores = np.array([log_chance(read(message, dict(zip(alphabet, k)))) for k in keys])
weight = np.exp(scores - scores.max())
exact = weight / weight.sum()
print(f"message {message!r}, {len(alphabet)} letters, {len(keys)} keys")
index = {k: i for i, k in enumerate(keys)}
m = len(alphabet)
flow_gap = 0.0
P = np.zeros((len(keys), len(keys)))
for i, k in enumerate(keys):
    for a in range(m):
        for b in range(m):
            new = list(k)
            new[a], new[b] = k[b], k[a]
            j = index[tuple(new)]
            take = min(1.0, math.exp(min(0, scores[j] - scores[i])))
            P[i, j] += take / m**2
            P[i, i] += (1 - take) / m**2
flow = exact[:, None] * P
print(f"largest |flow there - flow back| {np.abs(flow - flow.T).max():.1e}, largest |pi P - pi| {np.abs(exact @ P - exact).max():.1e}")
expected = np.minimum(exact[:, None], exact[None, :]) * 2 / m**2
off = (P > 0) & ~np.eye(len(keys), dtype=bool)
print(f"flow = (2/m^2) min(pi, pi'): largest difference {np.abs(flow - expected)[off].max():.1e}")
start = np.zeros(len(keys))
start[index[tuple(reversed(alphabet))]] = 1
for t in range(1, 2001):
    start = start @ P
    if t in (10, 100, 300, 1000, 2000):
        print(f"  after {t:4} tries the distribution of the key is {np.abs(start - exact).sum() / 2:.4f} from the posterior (total variation)")
rng = random.Random(1)
got = Counter()
tries = 300_000
for key, _ in walk(message, dict(zip(alphabet, reversed(alphabet))), tries, rng):
    got[tuple(key[a] for a in alphabet)] += 1
share = np.array([got[k] / tries for k in keys])
print(f"decoder.py, {tries:,} tries: total variation {np.abs(share - exact).sum() / 2:.3f}")
for a, letter in enumerate(alphabet):
    e = {b: sum(p for k, p in zip(keys, exact) if k[a] == b) for b in alphabet}
    s = {b: sum(p for k, p in zip(keys, share) if k[a] == b) for b in alphabet}
    b = max(e, key=e.get)
    print(f"  {letter} read as {b}: exact {e[b]:.3f}, walk {s[b]:.3f}")

print("\n== What decoder.py finds about the best key for the short message")
stored = json.loads((HERE / "shares.json").read_text())
rng = random.Random(1)
right = log_chance(stored["message"])
best = max(walk(stored["message"], dict(zip(SYMBOLS[1:], SYMBOLS[1:])), 60_000, rng), key=lambda x: x[1])
print(f"  {read(stored['message'], best[0])!r}, {best[1] - right:.2f} above the right key, {math.exp(best[1] - right):,.0f} times as likely")

print("\n== Without rejections the swaps alternate")
flat = np.zeros((6, 6))
perms = list(itertools.permutations(range(3)))
for i, k in enumerate(perms):
    for a, b in ((0, 1), (0, 2), (1, 2)):
        new = list(k)
        new[a], new[b] = k[b], k[a]
        flat[i, perms.index(tuple(new))] += 1 / 3
print("three letters, always two different ones swapped, all keys equally likely; after 100 and 101 swaps:")
print("  ", np.linalg.matrix_power(flat, 100)[0].round(3), np.linalg.matrix_power(flat, 101)[0].round(3))

print("\n== The leaving bound, on the same small chain")
# The best key and all keys within 4 of it that can be reached without going lower.
order = np.argsort(-exact)
top = order[0]
for depth in (2, 4):
    inside, todo = {top}, [top]
    while todo:
        i = todo.pop()
        for j in np.nonzero(P[i])[0]:
            if j not in inside and scores[j] > scores[top] - depth:
                inside.add(j)
                todo.append(j)
    A = np.array(sorted(inside))
    out = np.setdiff1d(np.arange(len(keys)), A)
    rate = flow[np.ix_(A, out)].sum() / exact[A].sum()
    x = np.where(np.isin(np.arange(len(keys)), A), exact, 0) / exact[A].sum()
    Q = P[np.ix_(A, A)]
    v = x[A].copy()
    for t in range(20):
        v = v @ Q
    print(f"  {len(A)} keys within {depth}: chance to leave per try {rate:.4f}; left within 20 tries {1 - v.sum():.3f}, bound {20 * rate:.3f}")
    assert 1 - v.sum() <= 20 * rate + 1e-12

print("\n== Correlated draws: the variance formula on the small chain")
f = np.array([k[0] == max(alphabet, key=lambda b: sum(p for q, p in zip(keys, exact) if q[0] == b)) for k in keys], float)
mean = exact @ f
g = f - mean
var = exact @ (g * g)
n = 2000
rho, h = [], g.copy()
for _ in range(n):
    rho.append((exact * g) @ h / var)
    h = P @ h
formula = var / n * (1 + 2 * sum((1 - k / n) * rho[k] for k in range(1, n)))
ends = rng.choices(range(len(keys)), weights=exact, k=400)
averages = []
cumulative = P.cumsum(1)
gen = np.random.default_rng(2)
state = np.array(ends)
total = np.zeros(len(ends))
for _ in range(n):
    total += f[state]
    u = gen.random(len(state))
    state = np.minimum((cumulative[state] < u[:, None]).sum(1), len(keys) - 1)
print(f"  share of one reading over {n} tries, started from the posterior: standard deviation by formula {formula**0.5:.4f}, from {len(ends)} runs {(total / n).std():.4f}; worth {var / formula:.0f} independent draws")

print("\n== The shares of the short message by a second program: 40 sets of 7 tempered walks in NumPy")
message, shares = stored["message"], stored["shares"]
L = np.array([[LOG[a + b] for b in SYMBOLS] for a in SYMBOLS])
code = np.array([0] + [SYMBOLS.index(c) for c in message] + [0])
C = np.zeros((27, 27))
np.add.at(C, (code[:-1], code[1:]), 1)
rows, cols = np.nonzero(C)
times = C[rows, cols]
powers = np.array([1, 0.8, 0.63, 0.5, 0.4, 0.3, 0.2])
SETS, STEPS, DROP = 40, 400_000, 100_000
gen = np.random.default_rng(4)
key = np.concatenate([np.zeros((SETS, 7, 1), int), gen.random((SETS, 7, 26)).argsort(2) + 1], 2)
total = lambda k: (L[k[..., rows], k[..., cols]] * times).sum(-1)
score = total(key)
held = np.zeros((27, 27))
s_, p_ = np.ogrid[:SETS, :7]
for t in range(STEPS):
    a, b = gen.integers(1, 27, (2, SETS, 7))
    new = key.copy()
    new[s_, p_, a], new[s_, p_, b] = key[s_, p_, b], key[s_, p_, a]
    new_score = total(new)
    take = np.log(gen.random((SETS, 7))) < powers * (new_score - score)
    key[take], score[take] = new[take], new_score[take]
    if t % 10 == 0:
        for i in range(t // 10 % 2, 6, 2):
            trade = np.log(gen.random(SETS)) < (powers[i] - powers[i + 1]) * (score[:, i + 1] - score[:, i])
            key[trade, i], key[trade, i + 1] = key[trade, i + 1], key[trade, i].copy()
            score[trade, i], score[trade, i + 1] = score[trade, i + 1], score[trade, i].copy()
        if t >= DROP:
            np.add.at(held, (np.arange(27)[None, :], key[:, 0]), 1)
held /= held.sum(1, keepdims=True)
gaps = [abs(held[SYMBOLS.index(a), SYMBOLS.index(b)] - p) for a in shares for b, p in shares[a].items()]
for a in shares:
    b = max(shares[a], key=shares[a].get)
    print(f"  {a} as {b}: {shares[a][b]:.3f} there, {held[SYMBOLS.index(a), SYMBOLS.index(b)]:.3f} here")
print(f"largest difference over all {len(gaps)} recorded readings: {max(gaps):.3f}")
