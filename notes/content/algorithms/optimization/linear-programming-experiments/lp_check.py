"""Checks every result the note states, against scipy's HiGHS, networkx or
brute force, and writes the values its figures are tested on.

usage: python3 -I lp_check.py > reference.json
"""
from fractions import Fraction as F
from pathlib import Path
import itertools, json, subprocess, sys

import networkx as nx
import numpy as np
from scipy.optimize import linprog

HERE = Path(__file__).parent


def solve_max(c, A, b, Ae=None, be=None):
    r = linprog(-np.array(c, float), A_ub=A, b_ub=b, A_eq=Ae, b_eq=be, method="highs-ds")
    assert r.status == 0, r.message
    return -r.fun, r.x, -r.ineqlin.marginals


def near(a, b):
    assert np.allclose(np.array(a, float), np.array(b, float), atol=1e-9), (a, b)


# The opening LP: 12, with 3 on the equality and 7 on x3 >= 0.
val, x, _ = solve_max([3, 0, -4], [[1, 1, 0], [0, 1, -1]], [5, 5], [[1, 0, 1]], [4])
near(val, 12)
near([3 * 1 - 7 * 0, 0, 3 * 1 - 7 * 1], [3, 0, -4])
# Its best points are (4, x2, 0) with x2 from 0 to 1.
for sign, want in ((1, 1), (-1, 0)):
    r = linprog([0, -sign, 0], A_ub=[[1, 1, 0], [0, 1, -1]], b_ub=[5, 5], A_eq=[[1, 0, 1], [3, 0, -4]], b_eq=[4, 12])
    near(r.x, [4, want, 0])

# The bakery.
c, A, b = [3, 2], [[2, 1], [1, 2], [0, 1]], [8, 7, 3]
val, x, y = solve_max(c, A, b)
near(val, 13), near(x, [3, 2]), near(y, [4 / 3, 1 / 3, 0])
dual = linprog(b, A_ub=-np.array(A).T, b_ub=[-3, -2])
near(dual.fun, 13), near(dual.x, y)
bakery = {"best": val, "point": x.round(9).tolist(), "multipliers": (3 * y).round(9).tolist()}

# Lowest ceiling a solver finds when one multiplier is held at each setting.
bakery["ceilings"] = []
for i, k in itertools.product(range(3), range(10)):
    bounds = [(0, None)] * 3
    bounds[i] = (k / 3, k / 3)
    r = linprog(b, A_ub=-np.array(A).T, b_ub=[-3, -2], bounds=bounds)
    bakery["ceilings"].append([i, k, None if r.status else round(r.fun, 9)])


def worth(hours):
    return solve_max(c, A, [hours, 7, 3])[0]


# What the next oven hour adds: 2, then 3/2, then 4/3, then nothing.
for h in range(0, 18):
    near(worth(h + 1) - worth(h), 2 if h < 3 else 3 / 2 if h < 5 else 4 / 3 if h < 14 else 0)
near(solve_max(c, A, [8, 8, 3])[0] - 13, 1 / 3)   # one more hour of work
near(solve_max(c, A, [8, 7, 4])[0], 13)           # one more tray of buns wanted
near(worth(9), 14 + 1 / 3)

# Profit written from each corner holds at every point, not only there.
rng = np.random.default_rng(1)
for bread, buns in rng.uniform(0, 5, (1000, 2)):
    oven, work, unsold = 8 - 2 * bread - buns, 7 - bread - 2 * buns, 3 - buns
    for form in (3 * bread + 2 * buns, 12 - 3 / 2 * oven + buns / 2, 13 - 4 / 3 * oven - work / 3,
                 9 - 3 * work + 4 * unsold, 6 + 3 * bread - 2 * unsold):
        near(form, 3 * bread + 2 * buns)


# The pivot from (4, 0) to (3, 2), one line at a time.
for h, y0 in rng.uniform(0, 2, (100, 2)):
    x0 = 4 - h / 2 - y0 / 2
    near(8 - 2 * x0 - y0, h), near(3 * x0 + 2 * y0, 12 - 3 / 2 * h + y0 / 2)
    w = 7 - x0 - 2 * y0
    near(w, 3 + h / 2 - 3 / 2 * y0), near(y0, 2 + h / 3 - 2 / 3 * w)

# Klee-Minty cubes, in exact fractions.
def simplex(c, A, b, gain):
    m, n = len(A), len(c)
    T = [[F(v) for v in A[i]] + [F(i == k) for k in range(m)] + [F(b[i])] for i in range(m)]
    red, basis, z, path = [F(v) for v in c] + [F(0)] * m, [n + i for i in range(m)], F(0), [0]
    while cand := [j for j in range(n + m) if red[j] > 0]:
        room = lambda j: min(T[i][-1] / T[i][j] for i in range(m) if T[i][j] > 0)
        e = max(cand, key=lambda j: (red[j] * (room(j) if gain else 1), -j))
        r = min((i for i in range(m) if T[i][e] > 0), key=lambda i: (T[i][-1] / T[i][e], basis[i]))
        T[r] = [v / T[r][e] for v in T[r]]
        for i in range(m):
            if i != r:
                f = T[i][e]
                T[i] = [u - f * w for u, w in zip(T[i], T[r])]
        f = red[e]
        red = [u - f * w for u, w in zip(red, T[r])]
        z += f * T[r][-1]
        basis[r] = e
        path.append(int(z))
    return path


def klee_minty(d):
    return ([2 ** (d - 1 - j) for j in range(d)],
            [[2 ** (i - j + 1) if j < i else int(i == j) for j in range(d)] for i in range(d)],
            [5 ** (i + 1) for i in range(d)])


assert klee_minty(3) == ([4, 2, 1], [[1, 0, 0], [4, 1, 0], [8, 4, 1]], [5, 25, 125])
assert simplex(*klee_minty(3), False) == [0, 20, 30, 50, 75, 95, 105, 125]
assert simplex(*klee_minty(3), True) == [0, 125]
assert all(len(simplex(*klee_minty(d), False)) == 2 ** d for d in range(2, 11))

# Max flow: run the printed program, compare its prices with every cut.
out = subprocess.run([sys.executable, "-I", HERE / "max_flow_lp.py"], capture_output=True, text=True, check=True).stdout
assert out == (HERE / "max_flow_lp.txt").read_text(), out
pipes = [line.split() for line in out.splitlines()[1:]]
edges = [(p[0][0], p[0][3], int(p[3])) for p in pipes]
priced = {p[0] for p in pipes if p[5] == "1"}
assert {p[5] for p in pipes} == {"0", "1"}
cuts = []
for k in range(5):
    for side in itertools.combinations("abcd", k):
        S = {"s", *side}
        across = {f"{u}->{w}": cap for u, w, cap in edges if u in S and w not in S}
        cuts.append((sum(across.values()), set(across), sorted(S)))
cuts.sort(key=lambda t: t[0])
assert cuts[0][0] == 9 < cuts[1][0] and cuts[0][1] == priced, cuts[:2]
G = nx.DiGraph()
G.add_weighted_edges_from(edges, weight="capacity")
assert nx.maximum_flow_value(G, "s", "t") == 9


def max_flow(room):  # solved as the linear program, with other capacities
    r = linprog([-(u == "s") for u, _, _ in edges], A_eq=[[(u == v) - (w == v) for u, w, _ in edges] for v in "abcd"],
                b_eq=[0] * 4, bounds=[(0, cap) for cap in room], method="highs-ds")
    return round(-r.fun, 9)


# The largest flow when one pipe has room for one more, for the figure.
caps = [cap for _, _, cap in edges]
widened = [max_flow([cap + (i == k) for k, cap in enumerate(caps)]) for i in range(len(caps))]
assert widened == [9 + (f"{u}->{w}" in priced) for u, w, _ in edges]

# Another largest flow leaves the pipe from a to b with room to spare.
other = [6, 3, 3, 3, 6, 3, 0, 6]
assert all(x <= cap for x, cap in zip(other, caps)) and other[2] < caps[2]
for v in "abcd":
    assert sum(x * ((u == v) - (w == v)) for x, (u, w, _) in zip(other, edges)) == 0
assert other[0] + other[1] == 9

# Levels between 0 and 1 never beat levels of 0 and 1, and corners are whole.
for _ in range(200):
    ends = [(u, w) for u, w in itertools.permutations("sabct", 2) if w != "s" and u != "t" and rng.random() < 0.6]
    cap = rng.integers(1, 9, len(ends))
    def drops(level):
        return sum(c * max(0, level[u] - level[w]) for (u, w), c in zip(ends, cap))
    whole = min(drops(dict(zip("sabct", (1, *mid, 0)))) for mid in itertools.product((0, 1), repeat=3))
    r = linprog([-(u == "s") for u, _ in ends] or [0], A_eq=[[(u == v) - (w == v) for u, w in ends] for v in "abc"],
                b_eq=[0] * 3, bounds=[(0, c) for c in cap], method="highs-ds")
    near(-r.fun, whole)
    assert whole <= drops(dict(zip("sabct", (1, *rng.random(3), 0)))) + 1e-9
    r = linprog(rng.normal(size=len(ends)), A_eq=[[(u == v) - (w == v) for u, w in ends] for v in "abc"],
                b_eq=[0] * 3, bounds=[(0, c) for c in cap], method="highs-ds")
    near(r.x, np.round(r.x))

# Whole corners: every square part of the balance rules has determinant 0, 1 or -1.
M = np.array([[(u == v) - (w == v) for u, w, _ in edges] for v in "abcd"], float)
for k in range(1, 5):
    for rows in itertools.combinations(range(4), k):
        for cols in itertools.combinations(range(len(edges)), k):
            assert round(np.linalg.det(M[np.ix_(rows, cols)]), 9) in (-1, 0, 1)

# What the prices are in the table's other four problems.
D = nx.DiGraph()
D.add_weighted_edges_from([("s", "a", 4), ("s", "b", 1), ("b", "a", 2), ("a", "t", 3), ("b", "t", 7)])
E, V = list(D.edges()), [v for v in D if v != "s"]
r = linprog([D[u][w]["weight"] for u, w in E], A_eq=[[(w == v) - (u == v) for u, w in E] for v in V], b_eq=[int(v == "t") for v in V], method="highs-ds")
dist = nx.single_source_dijkstra_path_length(D, "s")
near(r.eqlin.marginals, [dist[v] for v in V])


def game(P):  # the row player's best mix, its value and its prices
    m, n = P.shape
    r = linprog([0] * m + [-1], A_ub=np.c_[-P.T, np.ones(n)], b_ub=[0] * n, A_eq=[[1] * m + [0]], b_eq=[1], bounds=[(0, None)] * m + [(None, None)], method="highs-ds")
    return r.x[:m], -r.fun, -r.ineqlin.marginals


for _ in range(20):
    P = rng.integers(-5, 6, (3, 4)).astype(float)
    row, value, prices = game(P)
    column, value2, _ = game(-P.T)
    near(value, -value2)
    assert (P @ prices).max() <= value + 1e-9, "the prices hold the row player to the value"

K = nx.Graph([(0, "x"), (0, "y"), (1, "x"), (2, "x"), (2, "z"), (3, "z")])
val, _, y = solve_max([1] * 6, [[v in e for e in K.edges()] for v in K], [1] * len(K))
cover = {v for v, p in zip(K, y) if p > 0.5}
assert round(val) == 3 == len(cover) and all(set(e) & cover for e in K.edges())

I = [(1, 3), (2, 5), (4, 7), (6, 9), (8, 10), (2, 9)]
ends = sorted({e for _, e in I})
val, _, y = solve_max([1] * 6, [[lo <= p <= hi for lo, hi in I] for p in ends], [1] * len(ends))
stabs = [p for p, v in zip(ends, y) if v > 0.5]
assert round(val) == 3 == len(stabs) and all(any(lo <= p <= hi for p in stabs) for lo, hi in I)

# Vertex cover: a triangle and larger complete graphs give n/2 against n - 1.
for n in range(3, 8):
    G = nx.complete_graph(n)
    r = linprog([1] * n, A_ub=[[-(v in e) for v in G] for e in G.edges()], b_ub=[-1] * G.number_of_edges(), bounds=(0, 1))
    near(r.fun, n / 2)
    whole = min(k for k in range(n) if any(all(set(e) & set(s) for e in G.edges()) for s in itertools.combinations(G, k)))
    assert whole == n - 1
assert round(np.linalg.det([[1, 1, 0], [0, 1, 1], [1, 0, 1]])) == 2

json.dump({"bakery": bakery, "flow": out.splitlines(), "widened": widened}, sys.stdout, indent=1)
print()
