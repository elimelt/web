"""Checks every number in the note, and writes reference.json for the tests of
its figures. Needs numpy and scipy, runs in seconds:  python3 check_numbers.py

The reference values don't use the note's formulas. The best division comes
from a general solver, and a ceiling from maximizing the priced score over a
fine grid, one channel at a time."""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import linprog, minimize

import water_filling
from water_filling import bought, carried, ceiling, divide, noise, proved

near = lambda a, b, tol=5e-4: abs(a - b) <= tol


def solve(budget=1.0):
    r = minimize(lambda x: -carried(x), np.full(4, budget / 4), jac=lambda x: -1 / (noise + x), bounds=[(0, None)] * 4,
                 constraints={"type": "ineq", "fun": lambda x: budget - x.sum(), "jac": lambda x: -np.ones(4)},
                 method="SLSQP", options={"ftol": 1e-15, "maxiter": 500})
    return r.x, -r.fun


grid = np.linspace(0, 4, 400_001)


def grid_parts(price):
    """The most each channel can score alone when power costs `price`."""
    return [float((np.log(1 + grid / a) - price * grid).max()) for a in noise]


best_x, best = solve()
price = 1 / 0.95
assert np.allclose(best_x, [0.65, 0.35, 0, 0], atol=1e-4) and near(best, 1.6122), (best_x, best)
assert near(ceiling(price), best, 1e-6)

# Any price gives a true ceiling: no random division gets above any of them.
rng = np.random.default_rng(0)
X = rng.dirichlet(np.ones(4) * 0.7, 200_000)
r = np.log1p(X / noise).sum(1)
print(f"best of 200,000 random divisions {r.max():.4f}, solver {best:.4f}")
assert r.max() < best and all(r.max() <= ceiling(p) for p in np.linspace(0.05, 9, 400))

prices = {}
for p in (0.5, 0.8, 0.9, 1.0, 1.1, 1.2, 1.5, 2.0):
    parts = grid_parts(p)
    assert near(sum(parts) + p, ceiling(p), 1e-6)
    prices[str(p)] = {"best": parts, "ceiling": sum(parts) + p}
    print(f"price {p}: sells {bought(p).sum():.3f}, ceiling {ceiling(p):.4f}, {ceiling(p) - best:.4f} above the best")

splits = [[0.25] * 4, [1, 0, 0, 0], [0.6, 0.4, 0, 0], [0.65, 0.35, 0, 0], [0.5, 0.2, 0, 0]]
for x in splits:
    print(x, f"carries {carried(np.array(x)):.4f}, {best - carried(np.array(x)):.4f} short")

# The prices on "no channel gets less than nothing".
print("multipliers of x >= 0:", (price - 1 / (noise + best_x)).round(4))
nudged = best_x + [-0.005, -0.005, 0.01, 0]
print(f"0.01 forced onto channel C costs {best - carried(nudged):.5f}, its price says {0.01 * (price - 1 / 1.1):.5f}")

# The old price bounds what another budget can do.
for b in (0.5, 1.1, 2, 3):
    x, v = solve(b)
    print(f"budget {b}: {x.round(3)} changes the total by {v - best:+.4f}, price line {price * (b - 1):+.4f}")
    assert v - best <= price * (b - 1)

# The listing: what it returns carries its own proof.
for b in (0.001, 0.01, 0.5, 1, 2, 3, 10, 1000):
    x, p = divide(b)
    assert near(x.sum(), b, 1e-12) and (x >= 0).all() and ceiling(p, b) - carried(x) < 1e-6
    assert near(solve(b)[1], carried(x), 2e-6)

# The test alone, on whatever it is handed: what passes is allowed and near the best.
assert proved(np.array([0.65, 0.35, 0, 0]), price, 1, 1e-6)
assert not proved(bought(0.95), 0.95, 1, 0.1)  # sells more than there is
assert not proved(np.array([1.2, -0.2, 0, 0]), 1.0, 1, 1)
assert not proved(np.array([0.65, 0.35, 0, 0]), -1.0, 1, 1)
passed = 0
for k in range(20_000):
    x = best_x * rng.uniform(0.9, 1.1) + rng.normal(0, 0.03, 4) * [1, 1, 0.2, 0.2]
    if proved(x, rng.uniform(-0.5, 2), 1, 0.02):
        passed += 1
        assert x.min() >= 0 and x.sum() <= 1 + 1e-9 and carried(x) > best - 0.02
print(f"20,000 random divisions with random prices: {passed} pass the test, all allowed and within 0.02 of the best")
assert passed > 20

# A price for a division that came without one: the most that a little more power earns.
assert proved(np.array([0.65, 0.35, 0, 0]), (1 / (noise + [0.65, 0.35, 0, 0])).max(), 1, 1e-12)

# Averaging the best divisions of two budgets keeps to the average budget and
# carries at least the average, so the curve of the best total never sags.
half, more = divide(0.5)[0], divide(1.5)[0]
print(f"average of the best for 0.5 and 1.5 carries {carried((half + more) / 2):.4f}, "
      f"the totals average {(carried(half) + carried(more)) / 2:.4f}")
for a in np.linspace(0.05, 3, 25):
    for b in np.linspace(0.05, 3, 25):
        x = (divide(a)[0] + divide(b)[0]) / 2
        assert near(x.sum(), (a + b) / 2, 1e-9)
        assert (carried(divide(a)[0]) + carried(divide(b)[0])) / 2 <= carried(x) + 1e-9 <= solve((a + b) / 2)[1] + 1e-5

tried = []
water_filling.ceiling = lambda *a: tried.append(a) or ceiling(*a)
divide()
water_filling.ceiling = ceiling
print("prices the listing tries:", len(tried))
assert len(tried) == 10

# Two jobs, each worth 5 and 0.6 of the machine, all or nothing.
job = lambda p: 2 * max(5 - 0.6 * p, 0) + p
ps = np.linspace(0, 20, 200_001)
v = np.array([job(p) for p in ps])
relaxed = -linprog([-5, -5], A_ub=[[0.6, 0.6]], b_ub=[1], bounds=[(0, 1)] * 2).fun
print(f"jobs: lowest ceiling {v.min():.4f} at price {ps[v.argmin()]:.3f}; jobs that can be split earn {relaxed:.4f}")
assert near(v.min(), relaxed)

# Largest x^2 on [-1, 2]: x = -1 with price 2 passes all four conditions.
x = np.linspace(-1, 2, 300_001)
priced = x**2 + 2 * (x + 1)
assert (-3) ** 2 > (x**2).max()  # without the left end, whose price at x = 2 is 0
print(f"x^2: 1 at -1, {(x**2).max():.0f} at best; the priced score at -1 is {priced[0]:.0f}, its smallest value {priced.min():.0f}")

# x = 0 passes too: its slope is 0, so both prices can be 0, and nothing allowed is worse.
assert (x**2).argmin() == 100_000

# A convex problem with a gap: e^-x with x^2/y <= 0, y > 0. Only x = 0 is allowed,
# worth 1, but along y = x^3 the priced value falls to 0 at any price.
assert np.exp(-1e4) + 100 * 1e4**2 / 1e4**3 < 0.011

# Smallest x with x^2 <= 0: the floor -1/(4p) nears 0 and never gets there.
t = np.linspace(-3, 3, 600_001)
for p in (1, 10, 1000):
    assert near((t + p * t * t).min(), -1 / (4 * p), 1e-6)

Path(__file__).with_name("reference.json").write_text(json.dumps({
    "best": {"x": [0.65, 0.35, 0, 0], "carried": best, "price": price},
    "prices": prices,
    "splits": [{"x": x, "carried": float(sum(np.log(1 + xi / a) for xi, a in zip(x, noise)))} for x in splits],
    "budgets": {str(b): solve(b)[1] for b in (0.25, 0.5, 1, 1.1, 1.5, 2, 3)},
    "jobs": {"lowest": relaxed, "best": 5},
}, indent=1) + "\n")
