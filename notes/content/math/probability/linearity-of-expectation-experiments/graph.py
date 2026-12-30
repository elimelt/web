"""Cut the link graph of this site (links.json) in two.

Run: python3 graph.py > graph.txt    also writes the figure's data. About a minute.
The exact checks are on whole numbers: twice the average is kept, never a fraction.
"""
import itertools, json, pathlib, random
from fractions import Fraction as F
import numpy as np
from cut import split, crossing

here = pathlib.Path(__file__).parent
data = json.loads((here / "links.json").read_text())
n, links = len(data["notes"]), data["links"]
m = len(links)
near = {v: [] for v in range(n)}
for a, b in links:
    near[a].append(b)
    near[b].append(a)
assert len({tuple(sorted(e)) for e in links}) == m and all(a != b for a, b in links)
deg = np.array([len(near[v]) for v in near])
print(f"{n} notes, {m} linked pairs, half is {m / 2}; notes with no link: {(deg == 0).sum()}, most links on one note: {deg.max()}")


def promise(order, choose):
    """Twice the average final cut, after each step, if the rest were tossed."""
    side, path = {}, [m]
    for v in order:
        on = [side[u] for u in near[v] if u in side]
        zero, one = on.count(0), on.count(1)
        side[v] = choose(v, zero, one)
        # Each link to a placed neighbor turns from a half into 0 or 1.
        path.append(path[-1] + (one - zero if side[v] == 0 else zero - one))
    return side, path


greedy_side, greedy = promise(range(n), lambda v, zero, one: 0 if zero <= one else 1)
side = split(near)
assert side == greedy_side and greedy[-1] == 2 * crossing(near, side)
assert all(b >= a for a, b in zip(greedy, greedy[1:]))
gains = [b - a for a, b in zip(greedy, greedy[1:])]
print(f"cut.py in order of address: {crossing(near, side)} cross, {crossing(near, side) / m:.3f} of all; half plus {sum(gains) / 2}")

random.seed(312)
orders = []
for _ in range(2000):
    o = list(near)
    random.shuffle(o)
    orders.append(promise(o, lambda v, zero, one: 0 if zero <= one else 1)[1][-1] // 2)
print(f"the same with 2,000 random orders: average {np.mean(orders):.1f}, least {min(orders)}, most {max(orders)}")

coin = []
for r in range(12):
    s, p = promise(range(n), lambda v, zero, one: random.randrange(2))
    assert p[-1] == 2 * crossing(near, s)
    coin.append(p)

rng = np.random.default_rng(312)
a, b = np.array(links).T
tossed = []
for _ in range(100):
    x = rng.integers(0, 2, (10000, n), dtype=np.int8)
    tossed.append((x[:, a] != x[:, b]).sum(1))
tossed = np.concatenate(tossed)
print(f"1,000,000 tossed cuts: average {tossed.mean():.2f} (se {tossed.std() / 1000:.2f}), sd {tossed.std():.1f} (sqrt(m)/2 = {m**.5 / 2:.1f}), least {tossed.min()}, most {tossed.max()}")


def improve(x):
    """Move single notes across while that adds links to the cut."""
    x = x.copy()
    while True:
        moved = False
        for v in rng.permutation(n):
            nb = near[v]
            same = sum(x[u] == x[v] for u in nb)
            if 2 * same > len(nb):
                x[v] ^= 1
                moved = True
        if not moved:
            return x


found = [int((y[a] != y[b]).sum()) for y in (improve(rng.integers(0, 2, n)) for _ in range(2000))]
print(f"local search from 2,000 tossed starts: average {np.mean(found):.1f}, best found {max(found)} ({max(found) / m:.3f}); no proof that it is the best there is")
tri = sum(1 for p, q in links for r in set(near[p]) & set(near[q]) if r > q)
print("triangles in the graph:", tri)

# On all small graphs: the greedy cut has at least half, and the average over all splits is exactly half.
ok = True
for k in range(2, 6):
    pairs = list(itertools.combinations(range(k), 2))
    for bits in range(1, 1 << len(pairs)):
        es = [e for i, e in enumerate(pairs) if bits >> i & 1]
        nb = {v: [x + y - v for x, y in es if v in (x, y)] for v in range(k)}
        cuts = [sum(z[x] != z[y] for x, y in es) for z in itertools.product([0, 1], repeat=k)]
        ok &= F(sum(cuts), len(cuts)) == F(len(es), 2) and 2 * crossing(nb, split(nb)) >= len(es) and 2 * max(cuts) > len(es)
print("all graphs on 2 to 5 points: average over all splits is half, greedy at least half, best more than half:", ok)

fig = {"links": m, "greedy": greedy, "tossed": coin}
(here / "promise.json").write_text(json.dumps(fig, separators=(",", ":")))
