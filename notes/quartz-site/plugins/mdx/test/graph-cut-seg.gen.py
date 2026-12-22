"""Writes graph-cut-seg.fixture.json: minimum cuts of the segmentation network
of network-flows.mdx on the 48 x 48 astronaut crop, computed independently of
the figure's model. Capacities are rebuilt here from the same definitions
(add-one histograms of the seeds in 16 bins, -ln P scaled by 10, Boykov-Jolly
smoothness with sigma^2 the mean squared neighbour difference, seeds as hard
constraints) and the max flow is found with Dinic's algorithm. Each case
records the seeds, lambda, the flow value and the pixels from which t cannot
be reached in the final residual network.

    python3 graph-cut-seg.gen.py > graph-cut-seg.fixture.json
"""

import json
import math
import random
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
DATA = json.loads((ROOT / "content/algorithms/graphs/network-flow-experiments/astronaut-head-48.json").read_text())
W, H, PX = DATA["width"], DATA["height"], DATA["pixels"]
N = W * H
BINS, SCALE, HARD = 16, 10, 10**9


def rnd(x):  # JavaScript's Math.round
    return math.floor(x + 0.5)


def paint(seeds, x, y, r, label):
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            X, Y = x + dx, y + dy
            if 0 <= X < W and 0 <= Y < H:
                seeds[Y * W + X] = label


def paint_line(seeds, a, b, r, label):
    steps = max(abs(b[0] - a[0]), abs(b[1] - a[1]), 1)
    for k in range(steps + 1):
        paint(seeds, rnd(a[0] + (b[0] - a[0]) * k / steps), rnd(a[1] + (b[1] - a[1]) * k / steps), r, label)


PRESET = [
    (1, [(24, 9), (24, 36)]),
    (1, [(13, 13), (35, 13)]),
    (1, [(17, 25), (31, 25)]),
    (2, [(2, 2), (2, 45), (45, 45), (45, 2), (2, 2)]),
]


def strokes_to_seeds(strokes):
    seeds = [0] * N
    for label, pts in strokes:
        for a, b in zip(pts, pts[1:]):
            paint_line(seeds, a, b, 1, label)
    return seeds


def caps(seeds, lam):
    def hist(label):
        c = [1] * BINS
        for i in range(N):
            if seeds[i] == label:
                c[min(BINS - 1, PX[i] * BINS // 256)] += 1
        t = sum(c)
        return [v / t for v in c]

    pf, pb = hist(1), hist(2)
    diffs = []
    for y in range(H):
        for x in range(W):
            i = y * W + x
            if x + 1 < W:
                diffs.append((PX[i] - PX[i + 1]) ** 2)
            if y + 1 < H:
                diffs.append((PX[i] - PX[i + W]) ** 2)
    s2 = sum(diffs) / len(diffs)
    a, b, edges = [0] * N, [0] * N, []
    for i in range(N):
        k = min(BINS - 1, PX[i] * BINS // 256)
        if seeds[i] == 1:
            a[i], b[i] = HARD, 0
        elif seeds[i] == 2:
            a[i], b[i] = 0, HARD
        else:
            a[i], b[i] = rnd(-SCALE * math.log(pb[k])), rnd(-SCALE * math.log(pf[k]))
        for j in ([i + 1] if i % W < W - 1 else []) + ([i + W] if i + W < N else []):
            p = rnd(SCALE * lam * math.exp(-((PX[i] - PX[j]) ** 2) / (2 * s2)))
            if p > 0:
                edges.append((i, j, p))
    return a, b, edges


class Dinic:
    def __init__(self, n):
        self.n, self.g = n, [[] for _ in range(n)]

    def add(self, u, v, c, rc=0):
        self.g[u].append([v, c, len(self.g[v])])
        self.g[v].append([u, rc, len(self.g[u]) - 1])

    def maxflow(self, s, t):
        flow = 0
        while True:
            level = [-1] * self.n
            level[s] = 0
            q = deque([s])
            while q:
                u = q.popleft()
                for v, c, _ in self.g[u]:
                    if c > 0 and level[v] < 0:
                        level[v] = level[u] + 1
                        q.append(v)
            if level[t] < 0:
                return flow
            it = [0] * self.n

            def dfs(u, f):
                if u == t:
                    return f
                while it[u] < len(self.g[u]):
                    e = self.g[u][it[u]]
                    v, c, r = e
                    if c > 0 and level[v] == level[u] + 1:
                        d = dfs(v, min(f, c))
                        if d > 0:
                            e[1] -= d
                            self.g[v][r][1] += d
                            return d
                    it[u] += 1
                return 0

            while True:
                f = dfs(s, float("inf"))
                if f == 0:
                    break
                flow += f

    def cannot_reach(self, t):
        reach = [False] * self.n
        reach[t] = True
        q = deque([t])
        while q:
            v = q.popleft()
            for u, _, r in self.g[v]:
                # arc u -> v is self.g[u][r]
                if not reach[u] and self.g[u][r][1] > 0:
                    reach[u] = True
                    q.append(u)
        return reach


def solve(seeds, lam):
    import sys

    sys.setrecursionlimit(10000)
    a, b, edges = caps(seeds, lam)
    s, t = N, N + 1
    d = Dinic(N + 2)
    for i in range(N):
        if a[i] > 0:
            d.add(s, i, a[i])
        if b[i] > 0:
            d.add(i, t, b[i])
    for i, j, p in edges:
        d.add(i, j, p, p)
    flow = d.maxflow(s, t)
    reach = d.cannot_reach(t)
    return flow, [i for i in range(N) if not reach[i]]


rng = random.Random(7)
cases = []
for lam in (0, 3, 8, 16):
    seeds = strokes_to_seeds(PRESET)
    flow, fg = solve(seeds, lam)
    cases.append({"name": f"preset lambda={lam}", "lambda": lam, "preset": True, "fg_seeds": [i for i in range(N) if seeds[i] == 1], "bg_seeds": [i for i in range(N) if seeds[i] == 2], "flow": flow, "fg": fg})
for k in range(4):
    strokes = []
    for _ in range(rng.randint(1, 4)):
        label = rng.choice((1, 2))
        pts = [(rng.randrange(W), rng.randrange(H)) for _ in range(rng.randint(2, 4))]
        strokes.append((label, pts))
    seeds = strokes_to_seeds(strokes)
    lam = rng.choice((1, 5, 12))
    flow, fg = solve(seeds, lam)
    cases.append({"name": f"random {k} lambda={lam}", "lambda": lam, "preset": False, "fg_seeds": [i for i in range(N) if seeds[i] == 1], "bg_seeds": [i for i in range(N) if seeds[i] == 2], "flow": flow, "fg": fg})
print(json.dumps(cases, separators=(",", ":")))
