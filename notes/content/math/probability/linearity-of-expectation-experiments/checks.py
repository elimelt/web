"""Every number on the page that isn't from the graph (graph.py has those).

Run: python3 checks.py > checks.txt    (about half a minute, one process)
Exact where it says exact. Simulations use fixed seeds and give a standard error.
"""
import itertools, math, random
from fractions import Fraction as F
import numpy as np
from scipy.integrate import quad
from quicksort import quicksort

rng = np.random.default_rng(312)


def line(*a):
    print(*a)


# ---------------------------------------------------------------- the wire
# Boards are 1 wide, joints at whole numbers. A throw is an angle and an offset.
def polyline(headings, length):
    step = length / len(headings)
    d = np.stack([np.cos(headings), np.sin(headings)], 1) * step
    return np.vstack([[0, 0], np.cumsum(d, 0)])


def throws(points, n):
    """Crossings of each link in each of n throws, as an n by links table."""
    out = []
    for _ in range(0, n, 20000):
        t = rng.uniform(0, 2 * math.pi, 20000)
        u = rng.uniform(0, 1, 20000)
        h = np.outer(np.sin(t), points[:, 0]) + np.outer(np.cos(t), points[:, 1]) + u[:, None]
        out.append(np.abs(np.diff(np.floor(h), axis=1)))
    return np.concatenate(out).astype(int)


def summary(name, points, n=200000):
    x = throws(points, n)
    total = x.sum(1)
    half = x.shape[1] // 2
    a, b = x[:, :half].sum(1), x[:, half:].sum(1)
    share = np.bincount(total, minlength=5) / n
    line(f"{name:22s} mean {total.mean():.4f} (se {total.std() / math.sqrt(n):.4f})  halves {a.mean():.4f} + {b.mean():.4f}"
         f"  shares {np.round(share[:7], 4)}  E[X^2] {np.mean(total.astype(float)**2):.3f}  no crossing {share[0]:.4f}")


k = 60
flat = lambda turns: (np.arange(k) + 0.5) * turns * 2 * math.pi / k
reuleaux = np.concatenate([j * 2 * math.pi / 3 + (np.arange(20) + 0.5) * math.pi / 60 for j in range(3)])
line("THE WIRE, simulated, 200,000 throws each")
line(f"needle of length 1: 2/pi = {2 / math.pi:.5f}")
summary("needle, length 1", polyline(flat(0), 1))
summary("bent in a V, length 1", polyline(np.repeat([0, 2.2], 30), 1))
summary("straight, length pi", polyline(flat(0), math.pi))
summary("half a turn", polyline(flat(0.5), math.pi))
summary("ring", polyline(flat(1), math.pi))
summary("ring wound twice", polyline(flat(2), math.pi))
summary("Reuleaux triangle", polyline(reuleaux, math.pi))
summary("random zigzag", polyline(np.cumsum(rng.normal(0, 0.6, k)), math.pi))

# Straight wire of length L at angle t spans s = L sin t: floor(s) crossings, one more with chance s - floor(s).
line("straight, length pi, by integration over the angle")
exact = []
for c in range(5):
    def p(t):
        s = math.pi * math.sin(t)
        fl = math.floor(s)
        return (1 - (s - fl)) * (fl == c) + (s - fl) * (fl + 1 == c)
    cuts = [math.asin(j / math.pi) for j in (1, 2, 3)]
    exact.append(quad(p, 0, math.pi / 2, points=cuts, limit=200)[0] * 2 / math.pi)
line("  chance of 0..4 crossings", [round(v, 5) for v in exact], "sum", round(sum(exact), 6))
line("  mean", round(sum(c * v for c, v in enumerate(exact)), 6), " E[X^2]", round(sum(c * c * v for c, v in enumerate(exact)), 5))
line("  average absolute sine", round(quad(math.sin, 0, math.pi)[0] / math.pi, 6))
line("inscribed and circumscribed polygons of the circle of diameter 1: 2 / perimeter")
for m in (6, 24, 96, 1000):
    line(f"  {m:5d} sides: {2 / (m * math.tan(math.pi / m)):.6f} <= c <= {2 / (m * math.sin(math.pi / m)):.6f}")

# Two sets of joints at right angles, a grid of half-inch squares: length per crossing.
line("grid of 1.27 cm squares: cm of root per crossing =", round(math.pi * 1.27 / 4, 4))
pts = polyline(np.cumsum(rng.normal(0, 0.35, 400)), 100.0)
t, u, v = rng.uniform(0, 2 * math.pi, 4000), rng.uniform(0, 1, 4000), rng.uniform(0, 1, 4000)
q = pts / 1.27
hx = np.outer(np.cos(t), q[:, 0]) - np.outer(np.sin(t), q[:, 1]) + u[:, None]
hy = np.outer(np.sin(t), q[:, 0]) + np.outer(np.cos(t), q[:, 1]) + v[:, None]
c = np.abs(np.diff(np.floor(hx), axis=1)).sum(1) + np.abs(np.diff(np.floor(hy), axis=1)).sum(1)
line(f"  a made-up curve 100 cm long, 4,000 throws on the grid: mean count {c.mean():.2f} (se {c.std() / 4000**.5:.2f}), sd of one count {c.std():.1f}")

# ---------------------------------------------------------------- quicksort
line()
line("QUICKSORT")
H = [F(0)]
for i in range(1, 1001):
    H.append(H[-1] + F(1, i))
formula = lambda n: 2 * (n + 1) * H[n] - 4 * n
C = [F(0), F(0)]
acc = F(0)
for n in range(2, 201):
    acc += C[n - 1]
    C.append(n - 1 + 2 * acc / n)
line("recurrence equals 2(n+1)H_n - 4n exactly for n = 2..200:", all(C[n] == formula(n) for n in range(2, 201)))
line("pair sum equals it exactly for n = 2..200:", all(sum(F(2, d + 1) * (n - d) for d in range(1, n)) == formula(n) for n in range(2, 201)))


def pair_chance(n):
    """Exact chance that ranks i < j are compared, by following every pivot."""
    from functools import lru_cache

    @lru_cache(None)
    def go(lo, hi, i, j):
        t = F(0)
        for p in range(lo, hi + 1):
            if p in (i, j):
                t += 1
            elif p < i:
                t += go(p + 1, hi, i, j)
            elif p > j:
                t += go(lo, p - 1, i, j)
        return t / (hi - lo + 1)
    return all(go(1, n, i, j) == F(2, j - i + 1) for i in range(1, n) for j in range(i + 1, n + 1))


line("chance of comparing i and j is 2/(j-i+1), every pair, n = 2..12:", all(pair_chance(n) for n in range(2, 13)))
random.seed(312)
n, runs, counts = 1000, 2000, []
for r in range(runs):
    keys = list(range(n))
    if r % 2:
        random.shuffle(keys)
    seen = 0

    def less(a, b):
        global seen
        seen += 1
        return a < b
    assert quicksort(keys, less) == list(range(n))
    counts.append(seen)
counts = np.array(counts)
line(f"n = 1,000: formula {float(formula(1000)):.1f}")
for name, part in (("sorted input", counts[::2]), ("shuffled input", counts[1::2])):
    line(f"  {name}, {len(part)} sorts: mean {part.mean():.1f} (se {part.std(ddof=1) / len(part)**.5:.1f}), least {part.min()}, most {part.max()}")
line(f"  all {runs}: mean {counts.mean():.1f} (se {counts.std(ddof=1) / runs**.5:.1f})")
line("  all pairs:", n * (n - 1) // 2, " lg(1000!) =", round(math.lgamma(1001) / math.log(2), 1))
best = [0, 0]
for k in range(2, 1001):
    best.append(k - 1 + best[(k - 1) // 2] + best[k - 1 - (k - 1) // 2])
line("  pivot always in the middle:", best[1000], " random pivots cost", round(float(formula(1000)) / best[1000], 4), "times that")
line("  2 n ln n over n lg n = 2 ln 2 =", round(2 * math.log(2), 4))

# ---------------------------------------------------------------- shuffles
line()
line("SHUFFLES")
for n in range(1, 8):
    perms = list(itertools.permutations(range(n)))
    fixed = [sum(p[i] == i for i in range(n)) for p in perms]
    if n in (2, 4, 7):
        line(f"  {n} rows, all {len(perms)} orders: average in place {F(sum(fixed), len(perms))}, counts {[fixed.count(c) for c in range(n + 1)]}")
col = np.array([1] * 100 + [0] * 9900)
same = [int((rng.permutation(col) == col).sum()) for _ in range(20000)]
line(f"  10,000 rows, 1% ones: formula {(100**2 + 9900**2) / 10000}, 20,000 shuffles {np.mean(same):.2f} (se {np.std(same) / 20000**.5:.2f}), least {min(same)}, most {max(same)}")
rows = "aabbbc"
exact = F(sum(sum(x == y for x, y in zip(p, rows)) for p in itertools.permutations(rows)), math.factorial(6))
line(f"  column {rows}: every order gives {exact}, formula {F(4 + 9 + 1, 6)}")

# ---------------------------------------------------------------- 3-SAT
line()
line("CLAUSES of three different variables")
line("  assignments that satisfy one clause:", sum(any(b) for b in itertools.product([0, 1], repeat=3)), "of 8")
# All 8 sign patterns on three variables: no assignment satisfies them all. Any 7 can be satisfied.
signs = list(itertools.product([0, 1], repeat=3))
best = lambda cl: max(sum(any(x == s for x, s in zip(a, c)) for c in cl) for a in signs)
line("  the 8 clauses on one triple: best assignment satisfies", best(signs))
line("  every 7 of those 8 satisfiable:", all(best(cl) == 7 for cl in itertools.combinations(signs, 7)))
bad = 0
for _ in range(3000):
    v = random.randrange(3, 9)
    cl = [(random.sample(range(v), 3), [random.randrange(2) for _ in range(3)]) for _ in range(7)]
    if not any(all(any(a[x] == s for x, s in zip(*c)) for c in cl) for a in itertools.product([0, 1], repeat=v)):
        bad += 1
line("  random sets of 7 clauses over 3 to 8 variables, 3,000 of them, not satisfiable:", bad)

# ---------------------------------------------------------------- limits
line()
line("WHERE IT STOPS")
line("  times (1,2) or (2,1), equally likely: average of a/b", F(1, 2) * (F(1, 2) + 2), " average a / average b", F(3, 2) / F(3, 2))
line("  doubling bets, average won in round k:", [F(1, 2**(k - 1)) * F(1, 2) * (2**(k - 1) - 2**(k - 1)) for k in range(1, 5)],
     " average size of the win or loss in round k:", [F(1, 2**(k - 1)) * 2**(k - 1) for k in range(1, 5)])
line("  won after the first success in round k, less the losses before:", [2**(k - 1) - sum(2**j for j in range(k - 1)) for k in range(1, 9)])
