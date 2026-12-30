"""Cut the link graph of this site (links.json) in two.

Run: python3 graph.py > graph.txt    also writes the figure's data. About a minute.
The exact checks are on whole numbers: twice the average is kept, never a fraction.
"""
import itertools, json, pathlib, random
from fractions import Fraction as F
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import lil_matrix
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


def search(starts, moves):
    """Tabu search from many tossed starts at once. Each move takes the note that
    gains the most (or loses the least) and then holds it for 10 to 24 moves."""
    A = np.zeros((n, n), dtype=np.int32)
    A[a, b] = A[b, a] = 1
    rows = np.arange(starts)
    x = rng.choice([-1, 1], (starts, n)).astype(np.int32)
    gain = x * (x @ A)
    cut = (x[:, a] != x[:, b]).sum(1)
    best, best_x = cut.copy(), x.copy()
    held = np.zeros((starts, n), dtype=np.int32)
    for move in range(1, moves + 1):
        free = (held <= move) | (cut[:, None] + gain > best[:, None])
        v = np.where(free, gain + rng.random((starts, n), dtype=np.float32), -1e9).argmax(1)
        cut += gain[rows, v]
        x[rows, v] *= -1
        gain[rows, v] *= -1
        gain += 2 * A[v] * x * x[rows, v][:, None]
        held[rows, v] = move + 10 + rng.integers(0, 15, starts)
        better = cut > best
        best[better] = cut[better]
        best_x[better] = x[better]
    # Count the links of each best split again, from the list of links.
    assert (best == (best_x[:, a] != best_x[:, b]).sum(1)).all()
    return best


found = search(200, 40000)
values = sorted(set(found.tolist()), reverse=True)
print(f"tabu search, 200 tossed starts of 40,000 moves: best {values[0]} ({values[0] / m:.3f}), reached from {(found == values[0]).sum()} starts; next {values[1:4]}")

# Every split leaves at least one link of a triangle inside a group. The choice of
# triangles may be a few short of the most possible; any such choice gives a bound.
at = {tuple(sorted(e)): i for i, e in enumerate(links)}
triangles = [(p, q, r) for p, q in at for r in set(near[p]) & set(near[q]) if r > q]
uses = lil_matrix((m, len(triangles)))
for t, (p, q, r) in enumerate(triangles):
    for e in ((p, q), (p, r), (q, r)):
        uses[at[e], t] = 1
pack = milp(-np.ones(len(triangles)), constraints=LinearConstraint(uses.tocsr(), -np.inf, 1), integrality=1, bounds=Bounds(0, 1), options={"mip_rel_gap": 0.01})
chosen = [triangles[t] for t in np.flatnonzero(pack.x > 0.5)]
taken = [e for p, q, r in chosen for e in ((p, q), (p, r), (q, r))]
assert len(taken) == len(set(taken)) and all(e in at for e in taken)
print(f"triangles: {len(triangles)}; chosen so that no two share a link: {len(chosen)}; so no split has more than {m - len(chosen)} across.")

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
