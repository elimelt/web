"""The two pages: every number about them on the Bayesian inference page.

python3 pages.py averages.json > pages.txt      (about six minutes)

Simulated numbers carry their standard error. "Lost" is the expected number of
sign-ups given up against always showing the better version: the difference of
the rates for every visitor who sees the worse one.
"""

from fractions import Fraction as F
from math import comb, exp, factorial, log, sqrt

import json
import sys

import numpy as np
from scipy import stats

A0, B0 = (3, 20), (1, 4)  # sign-ups, visitors at the start
RATES = (0.15, 0.20)
N = 10_000
RUNS = {"share": (20000, 312), "draw": (10000, 5)}


def title(text):
    print(f"\n== {text}", flush=True)


def kl(q, p):
    return q * log(q / p) + (1 - q) * log((1 - q) / (1 - p))


def beta_integral(a, b):
    """Integral of p^a (1-p)^b over 0..1, exactly, by expanding (1-p)^b."""
    return sum(F((-1) ** j * comb(b, j), a + j + 1) for j in range(b + 1))


def b_beats_a(ka, na, kb, nb):
    """Exact chance that B's rate is above A's, both from uniform priors."""
    # Pr[A < x] is Pr[at least ka+1 of na+1 uniform points lie below x].
    total = F(0)
    for j in range(ka + 1, na + 2):
        total += comb(na + 1, j) * beta_integral(kb + j, nb - kb + na + 1 - j)
    return total / beta_integral(kb, nb - kb)


# ------------------------------------------------------------ simulations


def upper(share, room):
    """The highest rate r with D(share || r) <= room, by Newton's method from above."""
    r = np.minimum(share + np.sqrt(room / 2), 1 - 1e-9)
    for _ in range(12):
        d = -room + (1 - share) * np.log((1 - share) / (1 - r) + 1e-300) + np.where(share > 0, share * np.log(np.maximum(share, 1e-300) / r), 0)
        r = np.maximum(r - d * r * (1 - r) / np.maximum(r - share, 1e-12), share)
    return r


def simulate(rule, runs, n, rates=RATES, start=(A0, B0), seed=312, marks=(), batch=1, swap=None, forget=None, prior=(1, 1), views_now=False):
    """Shows n visitors one of two versions. Returns lost, signed, shown, lost at marks.

    batch: results reach the rule after every so many visitors. With views_now
    the bonus counts every view at once, while the share keeps to known results.
    """
    rng = np.random.default_rng(seed)
    signed = np.array([[start[0][0]], [start[1][0]]]) * np.ones((1, runs))
    shown = np.array([[start[0][1]], [start[1][1]]]) * np.ones((1, runs))
    seen_s, seen_n = signed.copy(), shown.copy()
    p = np.broadcast_to(np.array(rates, float).reshape(2, -1), (2, runs))
    lost, at, rows = np.zeros(runs), {}, np.arange(runs)
    with np.errstate(divide="ignore", invalid="ignore"):
        for t in range(1, n + 1):
            if swap and t == swap + 1:
                p, at["swap"] = p[::-1].copy(), lost.copy()
            views = shown if views_now else seen_n
            if rule == "draw":
                d = rng.beta(seen_s + prior[0], seen_n - seen_s + prior[1])
                pick = (d[1] > d[0]).astype(int)
            elif rule in ("share", "mean"):  # "mean" is the average of the belief
                m = seen_s / seen_n if rule == "share" else (seen_s + 1) / (seen_n + 2)
                pick = np.where(m[1] == m[0], rng.random(runs) < 0.5, m[1] > m[0]).astype(int)
            elif rule == "ucb1":
                u = seen_s / seen_n + np.sqrt(2 * log(views[:, 0].sum()) / views)
                pick = (u[1] > u[0]).astype(int)
            elif rule == "klucb":  # the bonus made for yes/no results
                u = upper(seen_s / seen_n, log(views[:, 0].sum()) / views)
                pick = (u[1] > u[0]).astype(int)
            elif rule == "test":  # 500 each, then whichever did better in the test
                if t <= 1000:
                    pick = np.full(runs, t % 2)
                    if t == 1:
                        tried = np.zeros((2, runs))
                else:
                    pick = np.where(tried[1] == tried[0], rows % 2, tried[1] > tried[0]).astype(int)
            hit = rng.random(runs) < p[pick, rows]
            if rule == "test" and t <= 1000:
                tried[pick, rows] += hit
            if forget:
                signed *= forget
                shown *= forget
            signed[pick, rows] += hit
            shown[pick, rows] += 1
            if t % batch == 0:
                seen_s, seen_n = signed.copy() if batch > 1 else signed, shown.copy() if batch > 1 else shown
            lost += p.max(0) - p[pick, rows]
            if t in marks:
                at[t] = lost.copy()
    return lost, signed, shown, at


def say(x):
    return f"{x.mean():.2f} ± {x.std() / sqrt(len(x)):.2f}"


# ------------------------------------------------------------ always the higher share


def stays(k, n, p, x, horizon):
    """Chance that sign-ups/visitors never falls below x in the next `horizon` visitors.

    Works forward over the number of new sign-ups, keeping the paths still alive.
    """
    alive = np.zeros(horizon + 2)
    alive[0] = 1.0
    counts = np.arange(horizon + 2)
    if k < x * n:
        return 0.0
    for m in range(1, horizon + 1):
        alive[1:] = alive[1:] * (1 - p) + alive[:-1] * p
        alive[0] *= 1 - p
        need = int(np.ceil(x * (n + m) - k - 1e-12))
        if need > 0:
            alive[:need] = 0
    return float(alive[counts >= 0].sum())


if __name__ == "__main__":
    title("The start: A 3 of 20, B 1 of 4")
    print("shares", 3 / 20, 1 / 4)
    print("B's next three visitors all leave:", round(0.8**3, 3), " share then", round(1 / 7, 4))
    print("B's next two all leave: share", round(1 / 6, 4))

    title("The curve and its constant, exactly")
    for n in range(0, 13):
        for k in range(n + 1):
            area = beta_integral(k, n - k)
            assert comb(n, k) * area == F(1, n + 1)
            assert beta_integral(k + 1, n - k) / area == F(k + 1, n + 2)
    print("C(n,k) * integral = 1/(n+1) and next = (k+1)/(n+2) for all k <= n <= 12")
    for name, (k, n) in (("A", A0), ("B", B0)):
        d = stats.beta(k + 1, n - k + 1)
        lo, hi = d.interval(0.95)
        print(f"{name}: next {F(k + 1, n + 2)} = {(k + 1) / (n + 2):.3f}  95% {lo:.3f} to {hi:.3f}  chance above one half {d.sf(0.5):.4f}")
    p = b_beats_a(*A0, *B0)
    print("chance that B is better:", p, float(p))
    d = np.random.default_rng(1).beta([[4], [2]], [[18], [4]], (2, 2_000_000))
    print("  by 2,000,000 draws:", (d[1] > d[0]).mean())

    title("What 95% means: 20 visitors, uniform prior, middle 95% of the curve")
    ends = [stats.beta(k + 1, 21 - k).interval(0.95) for k in range(21)]
    cover = lambda p: sum(stats.binom.pmf(k, 20, p) for k in range(21) if ends[k][0] <= p <= ends[k][1])
    grid = (np.arange(20000) + 0.5) / 20000
    inside = sum(stats.binom.pmf(k, 20, grid) * ((ends[k][0] <= grid) & (grid <= ends[k][1])) for k in range(21))
    print(f"held at a rate of 15%: {cover(0.15):.4f}  averaged over all rates {inside.mean():.4f}  worst {inside.min():.4f} at rate {grid[inside.argmin()]:.4f}, best {inside.max():.4f}")
    print(f" at a rate of 1%: {cover(0.01):.4f}, at 0.1%: {cover(0.001):.4f}")
    print(" rates 10% to 90%: worst", inside[(grid > 0.1) & (grid < 0.9)].min().round(4))

    title("Two priors after n visitors: the averages differ by at most s/(s+n)")
    for s, n in ((10, 20), (10, 1000)):
        print(s, n, round(s / (s + n), 4))

    title("Always the version with the higher share so far")
    xs = np.linspace(0.02, 0.15, 53)
    for horizon in (1000, 3000):
        a = np.array([stays(*A0, 0.15, x, horizon) for x in xs])
        b = np.array([stays(*B0, 0.20, x, horizon) for x in xs])
        # A's lowest share falls between two neighbouring x with chance a[i]-a[i+1].
        step = a[:-1] - a[1:]
        low = (step * (1 - b[:-1])).sum() + a[-1] * (1 - b[-1])
        high = (step * (1 - b[1:])).sum() + a[-1] * (1 - b[-1])
        print(f"horizon {horizon}: A ends up shown with chance {low:.3f} to {high:.3f}; A's share never below 14.9%: {stays(*A0, 0.15, 0.149, horizon):.3f}")
    marks = (1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 1500, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, N)
    lines = {}
    lost, signed, shown, at = simulate("share", 20000, N, marks=marks)
    lines["share"] = [round(float(at[m].mean()), 2) for m in marks]
    print("simulated, 20,000 runs of 10,000: lost", say(lost))
    late = (at[N] - at[9000]) / 50
    print("  runs whose last 1,000 visitors all saw A:", (late > 0.999).mean(), " all B:", (late < 0.001).mean())
    print("  lost in those stuck on A, median", np.median(lost[late > 0.999]))

    lost, *_, at = simulate("mean", 20000, N, marks=(9000,), seed=6)
    print("higher average of the belief instead: lost", say(lost), " last 1,000 all saw A:", ((lost - at[9000]) / 50 > 0.999).mean())

    title("Draw from each belief: 10,000 runs of 10,000")
    lost, signed, shown, at = simulate("draw", 10000, N, marks=marks, seed=5)
    lines["draw"] = [round(float(at[m].mean()), 2) for m in marks]
    print("lost", say(lost), " middle 90%", np.quantile(lost, [0.05, 0.95]).round(1), " more than 100:", (lost > 100).mean())
    print("visitors shown A", say(shown[0] - 20), " median", np.median(shown[0] - 20))
    print("lost at 1,000:", say(at[1000]), " from 1,000 to 10,000:", say(at[N] - at[1000]))
    print("first visitor sees B:", 1 - (at[1] > 0).mean(), "(exact", round(float(p), 4), ")")
    lines["split"] = [round(0.025 * m, 2) for m in marks]
    if len(sys.argv) > 1:
        json.dump({"marks": marks, **lines}, open(sys.argv[1], "w"))
    print("averages", json.dumps({"marks": marks, **lines}))

    title("Other priors, 15% and 20%, 4,000 runs")
    for prior in ((1, 1), (2, 8), (1.5, 8.5), (20, 80), (1, 19)):
        a, b = prior
        d = np.random.default_rng(2).beta([[3 + a], [1 + a]], [[17 + b], [3 + b]], (2, 1_000_000))
        print(f"worth {a} sign-ups and {b} who left: B better at the start {(d[1] > d[0]).mean():.3f}, lost {say(simulate('draw', 4000, N, seed=41, prior=prior)[0])}", flush=True)

    title("Three pairs of rates, 10,000 visitors (share 20,000 runs, draw 10,000, others 4,000)")
    for rates in ((0.15, 0.16), (0.15, 0.20), (0.15, 0.30)):
        print(rates, "even split", round((rates[1] - rates[0]) * N / 2, 1), end="  ")
        for rule in ("share", "test", "draw", "ucb1", "klucb"):
            print(rule, say(simulate(rule, RUNS.get(rule, (4000, 77))[0], N, rates=rates, seed=RUNS.get(rule, (4000, 77))[1])[0]), end="  ", flush=True)
        print()

    title("The floor")
    D = kl(*RATES)
    g = RATES[1] - RATES[0]
    print(f"D(15%||20%) = {D:.5f}; visitors per factor e {1 / D:.1f}, lost {g / D:.2f}; per tenfold {log(10) / D:.0f} visitors, lost {g / D * log(10):.1f}")
    print(f"for 1 point: D {kl(0.15, 0.16):.6f}, lost per tenfold {0.01 / kl(0.15, 0.16) * log(10):.1f}; for 15 points: {0.15 / kl(0.15, 0.30) * log(10):.1f}")
    print(f"g ln n / D at n = 10,000: {g / D * log(N):.1f};  D(15%||21%) = {kl(0.15, 0.21):.5f}")
    lost, *_ , at = simulate("draw", 1500, 100_000, marks=(1000, N), seed=9)
    print("draw, 1,500 runs of 100,000: 1,000 to 10,000", say(at[N] - at[1000]), "  10,000 to 100,000", say(lost - at[N]))

    title("The two proofs, checked against simulation")
    for q in (0.21, 0.25):
        one, _, shown, _ = simulate("draw", 2000, N, seed=31)
        two, *_ = simulate("draw", 2000, N, rates=(q, 0.20), seed=32)
        gap = min(0.05, q - 0.20)
        floor = log(gap * N / (4 * (one.mean() + two.mean()))) / kl(0.15, q)
        print(f"other world with A at {q:.0%}: lost {one.mean():.1f} and {two.mean():.1f}, visitors to A {shown[0].mean() - 20:.0f}, floor from the proof {floor:.0f}")
    for n, runs in ((1000, 4000), (10_000, 1000)):
        lost, *_ = simulate("draw", runs, n, rates=np.random.default_rng(33).random((2, runs)), start=((0, 0), (0, 0)), seed=34)
        print(f"rates from the uniform prior, {n:,} visitors, {runs:,} runs: lost {say(lost)}, proved to be at most {4 * sqrt(2 * n * log(n)) + 4:.0f}")
