"""How sure is the equal-loss curve that the note's figure draws?

Refits L = E + A/N^alpha + B/D^beta to the 240 runs that Besiroglu et al. read
off a plot in Hoffmann et al. (2022), then again to 1,000 resamples of them,
and reads the note's numbers off every fit.

    python fit_uncertainty.py svg_extracted_data.csv > fit_uncertainty.json

The data file is in github.com/epoch-research/analyzing-chinchilla under data/.
As in their paper: residuals of log loss, a Huber loss with delta 0.001, and
the five runs with the fewest tokens per parameter left out.
"""
import csv, json, sys

import numpy as np
from scipy.optimize import minimize

PAPER = dict(E=1.8172, A=482.01, B=2085.43, alpha=0.3478, beta=0.3658)


def objective(p, ln, ld, ll):
    a, alpha, b, beta, e = p
    terms = np.stack([a - alpha * ln, b - beta * ld, np.full_like(ln, e)])
    top = terms.max(0)
    part = np.exp(terms - top)
    r = top + np.log(part.sum(0)) - ll
    w = part / part.sum(0)
    d = 1e-3
    g = np.clip(r, -d, d)
    value = np.where(abs(r) <= d, r * r / 2, d * (abs(r) - d / 2)).sum()
    return value * 1e3, np.array([(g * w[0]).sum(), -(g * w[0] * ln).sum(), (g * w[1]).sum(),
                                  -(g * w[1] * ld).sum(), (g * w[2]).sum()]) * 1e3


def fit(n, d, loss, starts):
    best = None
    for s in starts:
        r = minimize(objective, s, args=(np.log(n), np.log(d), np.log(loss)), jac=True, method="BFGS", options=dict(maxiter=3000))
        if best is None or r.fun < best.fun:
            best = r
    a, alpha, b, beta, e = best.x
    return dict(E=np.exp(e), A=np.exp(a), B=np.exp(b), alpha=alpha, beta=beta), best.x


def readings(f):
    """What the note says about LLaMA-7B, under one set of constants."""
    E, A, B, al, be = (f[k] for k in ("E", "A", "B", "alpha", "beta"))
    if al <= 0 or be <= 0:
        return None
    room0 = A / 7e9 ** al + B / 1e12 ** be
    n = np.logspace(8.5, 13, 9001)
    room = room0 - A / n ** al
    n, room = n[room > 0], room[room > 0]
    d = (B / room) ** (1 / be)
    train = 6 * n * d
    pick = lambda s: int((train + 2 * n * s).argmin())
    i = pick(0)
    half = room0 - A / 3.5e9 ** al
    big = np.logspace(9.5, 13, 9001)
    left = A / 280e9 ** al + B / 300e9 ** be - A / big ** al
    big, left = big[left > 0], left[left > 0]
    cost = big * (B / left) ** (1 / be)
    return dict(loss=E + room0, cheapest_n=n[i], cheapest_d=d[i], train_ratio=6 * 7e9 * 1e12 / train[i],
                ratio_1e23=ratio(f, 1e23), smallest_n=(A / room0) ** (1 / al),
                n_at_10T=n[pick(1e13)], half_size_tokens=(B / half) ** (1 / be) if half > 0 else np.inf,
                cheapest_tokens_per_param=d[i] / n[i], gopher_train_ratio=280e9 * 300e9 / cost.min(), gopher_size_ratio=280e9 / big[cost.argmin()],
                own_volume=3e12 * (al * A / 7e9 ** al / (be * B / 1e12 ** be) - 1))


def ratio(f, c):
    g = (f["alpha"] * f["A"] / (f["beta"] * f["B"])) ** (1 / (f["alpha"] + f["beta"]))
    n = g * (c / 6) ** (f["beta"] / (f["alpha"] + f["beta"]))
    return c / 6 / n / n


def main():
    rows = list(csv.DictReader(open(sys.argv[1])))
    n = np.array([float(r["Model Size"]) for r in rows])
    d = np.array([float(r["Training FLOP"]) for r in rows]) / 6 / n
    loss = np.array([float(r["loss"]) for r in rows])
    keep = np.argsort(d / n)[5:]
    n, d, loss = n[keep], d[keep], loss[keep]
    start = [np.log(PAPER["A"]), PAPER["alpha"], np.log(PAPER["B"]), PAPER["beta"], np.log(PAPER["E"])]
    grid = [[a, al, b, be, e] for a in (5, 8) for al in (.25, .4) for b in (5, 8) for be in (.25, .4) for e in (.4, .7)]
    ours, x = fit(n, d, loss, [start] + grid)
    rng = np.random.default_rng(0)
    draws = []
    for _ in range(1000):
        i = rng.integers(len(n), size=len(n))
        r = readings(fit(n[i], d[i], loss[i], [x, start])[0])
        if r:
            draws.append(r)
    show = lambda q: {k: float(np.quantile([r[k] for r in draws], q, method="nearest")) for k in draws[0]}
    print(json.dumps(dict(
        runs=len(n), params=[n.min(), n.max()], tokens=[d.min(), d.max()], tokens_per_param=[(d / n).min(), (d / n).max()], loss=[loss.min(), loss.max()],
        flops=[(6 * n * d).min(), (6 * n * d).max()], ours=ours, paper=PAPER, at_paper=readings(PAPER), at_ours=readings(ours), draws=len(draws),
        low80=show(.1), median=show(.5), high80=show(.9)), indent=1))


main()
