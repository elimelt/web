"""Numbers for the two shuffles on the page, exact unless a line says otherwise.
    python3 shuffles.py > shuffles.txt
"""
import itertools
import math
import random
from fractions import Fraction as F
from math import comb, factorial

import numpy as np
from scipy.stats import norm


# ---- top card back in at a random place

def seen(n, t, p=None):
    """q[j]: chance that t draws from n equally likely cards show j different ones."""
    q = [F(0)] * (n + 1)
    q[0] = F(1)
    for _ in range(t):
        q = [q[j] * F(j, n) + (q[j - 1] * F(n - j + 1, n) if j else 0) for j in range(n + 1)]
    return q


def seen_float(n, t):
    q = np.zeros(n + 1)
    q[0] = 1.0
    j = np.arange(n + 1)
    out = [q.copy()]
    for _ in range(t):
        q = q * j / n + np.concatenate([[0.0], q[:-1] * (n - j[1:] + 1) / n])
        out.append(q.copy())
    return out


def top_distance(n, q):
    """Exact distance from uniform. A deck moved back to front (any card to the
    top) is at the same distance, and there it is easy: after j different cards
    the top j are in random order and the rest lie as they did. An order whose
    longest run of untouched cards at the bottom is a can come from any j >= n - a,
    each time with chance (n - j)!/n!."""
    total = 0
    # c[j] = q[j] (n-j)!, the chance of a reachable order times n!
    c = [q[j] * factorial(n - j) if isinstance(q[j], F) else q[j] * math.exp(math.lgamma(n - j + 1)) for j in range(n + 1)]
    tail = [0] * (n + 2)
    for j in range(n, -1, -1):
        tail[j] = tail[j + 1] + c[j]
    for a in range(1, n + 1):
        # orders whose bottom cards are rising for exactly a places: 1/a! - 1/(a+1)! of all
        if isinstance(q[0], F):
            share = F(1, factorial(a)) - (F(1, factorial(a + 1)) if a < n else 0)
        else:
            share = math.exp(-math.lgamma(a + 1)) - (math.exp(-math.lgamma(a + 2)) if a < n else 0)
        total += share * abs(tail[n - a] - 1) / 2
    return total


def brute_top(n, steps):
    """Distances by moving the whole distribution over all n! orders."""
    p = {tuple(range(n)): F(1)}
    out = []
    for _ in range(steps):
        new = {}
        for deck, w in p.items():
            for i in range(n):
                d = deck[1:i + 1] + (deck[0],) + deck[i + 1:]
                new[d] = new.get(d, 0) + w / n
        p = new
        u = F(1, factorial(n))
        out.append((sum(abs(w - u) for w in p.values()) + (factorial(n) - len(p)) * u) / 2)
    return out


def finished(n, t):
    """Exact joint check of the claim: the chance of each order given that the
    bottom card was put back at move t exactly."""
    p = {(tuple(range(n)), False): F(1)}
    for step in range(t):
        new = {}
        for (deck, done), w in p.items():
            if done:
                continue
            for i in range(n):
                d = deck[1:i + 1] + (deck[0],) + deck[i + 1:]
                key = (d, deck[0] == n - 1)
                new[key] = new.get(key, 0) + w / n
        p = new
    return [w for (d, done), w in p.items() if done]


print("== top card back in at a random place")
for n in (4, 5, 6):
    b = brute_top(n, 12)
    f = [top_distance(n, seen(n, t)) for t in range(1, 13)]
    print(f"n={n}: formula equals the full distribution for 1 to 12 moves:", b == f)
for n, t in ((4, 7), (5, 9)):
    w = finished(n, t)
    print(f"n={n}: bottom card put back at move {t}: {len(w)} orders of {factorial(n)}, all equally likely:", len(set(w)) == 1)
n = 52
H = sum(F(1, k) for k in range(1, n + 1))
print(f"mean moves until the bottom card is put back, n H_n = {float(n * H):.2f}")
wait = [F(n, k) for k in range(1, n)]
print("first card beneath it after", float(wait[0]), "moves on average, the second", float(wait[1]), "more; sum + last move", float(sum(wait) + 1))
qs = seen_float(n, 500)
# The bottom card is put back once 52 "coupons" are in: waits n/1 ... n/(n-1), then 1 = n/n.
print("moves: chance that the bottom card isn't back yet, exact distance")
first = {}
for t in range(0, 501):
    late = 1 - qs[t][n]
    d = top_distance(n, qs[t])
    for level in (0.5, 0.25, 0.01):
        if d < level and ("d", level) not in first:
            first[("d", level)] = t
        if late < level and ("b", level) not in first:
            first[("b", level)] = t
    if t in (50, 100, 150, 156, 200, 205, 236, 250, 300, 400):
        print(f"{t:4d} {late:.4f} {d:.4f}")
print("first move count with the distance (d) or the bound (b) below a level:", first)

# ---- riffles

print("\n== riffles")


def eulerian(n):
    row = [1]
    for m in range(2, n + 1):
        row = [(s + 1) * (row[s] if s < len(row) else 0) + (m - s) * (row[s - 1] if s else 0) for s in range(m)]
    return row


def breaks(deck):
    """Cards that lie above their predecessor: i + 1 somewhere above i."""
    at = {c: i for i, c in enumerate(deck)}
    return sum(at[c + 1] < at[c] for c in range(len(deck) - 1))


def chance(n, t, s):
    a = 2 ** t
    return F(comb(a - s + n - 1, n), a ** n) if a > s else F(0)


def riffle_distance(n, t):
    E = eulerian(n)
    u = F(1, factorial(n))
    return sum(E[s] * abs(chance(n, t, s) - u) for s in range(n)) / 2


def brute_riffle(n, t):
    """Every one of the 2^n coin sequences, t times over."""
    p = {tuple(range(n)): F(1)}
    for _ in range(t):
        new = {}
        for deck, w in p.items():
            for bits in itertools.product((0, 1), repeat=n):
                k = bits.count(0)
                top, bottom = iter(deck[:k]), iter(deck[k:])
                d = tuple(next(bottom) if b else next(top) for b in bits)
                new[d] = new.get(d, 0) + w / 2 ** n
        p = new
    return p


for n, t in ((3, 1), (4, 2), (5, 2), (6, 2)):
    p = brute_riffle(n, t)
    ok = all(p.get(d, 0) == chance(n, t, breaks(d)) for d in itertools.permutations(range(n)))
    u = F(1, factorial(n))
    dist = (sum(abs(w - u) for w in p.values()) + (factorial(n) - len(p)) * u) / 2
    print(f"n={n}, {t} riffles: the formula gives every order's exact chance: {ok}; distance agrees: {dist == riffle_distance(n, t)}")
count = [0] * 6
for d in itertools.permutations(range(6)):
    count[breaks(d)] += 1
print("orders of 6 cards by breaks:", count, "Eulerian:", eulerian(6))

n = 52
E = eulerian(n)
print("riffles: exact distance, chance that two of 52 labels are equal, share of all orders within reach")
for t in range(1, 15):
    clash = 1 - math.prod(1 - i / 2 ** t for i in range(n)) if 2 ** t >= n else 1.0
    reach = F(sum(E[s] for s in range(min(n, 2 ** t))), factorial(n))
    print(f"{t:3d} {float(riffle_distance(n, t)):.4f} {clash:.4f} {float(reach):.3g}")
print("mean number of breaks in a random order:", (n - 1) / 2, " sd:", round(math.sqrt((n + 1) / 12), 3))
print("1.5 lg 52 =", round(1.5 * math.log2(52), 2), " 2 lg 52 =", round(2 * math.log2(52), 2))
for t in (5, 6, 7, 8, 9):
    theta = t - 1.5 * math.log2(52)
    print(f"  normal limit at {t}: {1 - 2 * norm.cdf(-2 ** -theta / (4 * math.sqrt(3))):.3f}")

u = F(1, factorial(n))
for t in (7, 8, 10):
    s_top = max(s for s in range(n) if chance(n, t, s) > u)
    after = sum(E[s] * chance(n, t, s) for s in range(s_top + 1))
    fair = F(sum(E[: s_top + 1]), factorial(n))
    print(f"after {t} riffles, at most {s_top} breaks: chance {float(after):.3f}, in a random deck {float(fair):.3f}; "
          f"untouched order {float(chance(n, t, 0) / u):.3g} times too likely")
for m in (52, 104, 208, 416):
    line = [float(riffle_distance(m, t)) for t in range(1, 20)]
    print(f"n={m}: riffles until the distance is below 0.99 / 0.5 / 0.25 / 0.01:",
          [next(i + 1 for i, d in enumerate(line) if d < level) for level in (0.99, 0.5, 0.25, 0.01)], "1.5 lg n =", round(1.5 * math.log2(m), 2))

# ---- swapping two different cards: a period

print("\n== swaps of two different cards, 5 cards")
p = {tuple(range(5)): F(1)}
for t in range(1, 31):
    new = {}
    for deck, w in p.items():
        for i, j in itertools.combinations(range(5), 2):
            d = list(deck)
            d[i], d[j] = d[j], d[i]
            d = tuple(d)
            new[d] = new.get(d, 0) + w / 10
    p = new
    if t in (1, 5, 10, 30):
        u = F(1, 120)
        print(t, "moves: distance", round(float((sum(abs(w - u) for w in p.values()) + (120 - len(p)) * u) / 2), 6), " orders possible:", len(p))

# ---- watch the card second from the bottom instead

print("\n== the card second from the bottom")
for n0, t in ((4, 5), (5, 7)):
    p = {(tuple(range(n0)), False): F(1)}
    for _ in range(t):
        new = {}
        for (deck, done), w in p.items():
            if done:
                continue
            for i in range(n0):
                d = deck[1:i + 1] + (deck[0],) + deck[i + 1:]
                key = (d, deck[0] == n0 - 2)
                new[key] = new.get(key, 0) + w / n0
        p = new
    w = [v for (d, done), v in p.items() if done]
    print(f"n={n0}: put back at move {t}: {len(w)} orders, all equally likely:", len(set(w)) == 1)
print("mean moves for 52 cards, n (H_n - 1):", round(float(52 * (H - 1)), 2))
print("not back after 236 moves:", round(float(1 - qs[236][52] - qs[236][51]), 4))

# ---- the small example on the page, and the numbers of the figure

print("\n== eight cards, one riffle, undone by a stable sort on the coins")
coins = [1, 0, 0, 1, 0, 1, 1, 0]
top, bottom = iter(range(1, coins.count(0) + 1)), iter(range(coins.count(0) + 1, 9))
deck = [next(bottom) if c else next(top) for c in coins]
print("coins", *coins)
print("cards", *deck)
print("stable sort by coin:", *(card for _, card in sorted(zip(coins, deck), key=lambda x: x[0])))

random.seed(4)
ok = True
for _ in range(2000):
    deck = list(range(52))
    labels = [""] * 52
    for _ in range(7):
        c = [random.getrandbits(1) for _ in deck]
        k = c.count(0)
        order = []
        i, j = 0, k
        for bit in c:
            order.append(j if bit else i)
            j, i = (j + 1, i) if bit else (j, i + 1)
        deck = [deck[x] for x in order]
        labels = [labels[x] + str(bit) for x, bit in zip(order, c)]
    # sorted by the whole label, first riffle in the highest place
    ok &= [card for _, card in sorted(zip(labels, deck), key=lambda x: x[0])] == list(range(52))
print("2,000 decks after 7 riffles are put back in order by a stable sort on 7-bit labels:", ok)

import json
from pathlib import Path

n = 52
Path(__file__).with_name("shuffles.json").write_text(json.dumps({
    "riffles": [round(float(riffle_distance(n, t)), 4) for t in range(1, 15)],
    "clash": [round(1 - math.prod(1 - i / 2 ** t for i in range(n)) if 2 ** t >= n else 1.0, 4) for t in range(1, 15)],
}))
