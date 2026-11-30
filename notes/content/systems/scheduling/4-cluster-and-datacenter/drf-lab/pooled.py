"""Experiment 1: pooled, divisible allocation on real demand vectors.

Each user in a trace window is modeled as a Leontief user whose task vector is
the mean (CPU, memory) request of its tasks in that window, with an unbounded
backlog. Resources are pooled (machine boundaries ignored) and tasks are
divisible, which is the setting of the DRF paper's property proofs. Compares
DRF, asset fairness and CEEI (competitive equilibrium from equal incomes) on:
utilization, sharing-incentive violations, and the largest gain a user gets by
misreporting its demand vector (strategy-proofness).

    python3 -I pooled.py ARR_DIR OUT.json
"""
import json, sys, os
import numpy as np

GRID = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0, 4.0]


def level_alloc(d, key):
    """Equalize key(d_i) * t_i across users until a resource is full.
    d: (n, m) demand per task as fraction of capacity. Returns tasks t."""
    k = key(d)
    t = 1.0 / k                     # tasks at common level s = 1
    use = (t[:, None] * d).sum(0)   # resource use at s = 1
    return t / use.max()


def drf(d):
    return level_alloc(d, lambda d: d.max(1))


def asset(d):
    return level_alloc(d, lambda d: d.sum(1))


def ceei(d, iters=200):
    """Eisenberg-Gale for two resources with equal budgets: prices
    p = n (theta, 1 - theta) maximize sum log(p . d_i); t_i = 1 / (p . d_i)."""
    n = len(d)
    f = lambda th: np.log(th * d[:, 0] + (1 - th) * d[:, 1]).sum()
    lo, hi = 0.0, 1.0
    g = (np.sqrt(5) - 1) / 2
    a, b = hi - g * (hi - lo), lo + g * (hi - lo)
    fa, fb = f(a), f(b)
    for _ in range(iters):
        if fa < fb:
            lo, a, fa = a, b, fb
            b = lo + g * (hi - lo); fb = f(b)
        else:
            hi, b, fb = b, a, fa
            a = hi - g * (hi - lo); fa = f(a)
    th = (lo + hi) / 2
    p = n * np.array([th, 1 - th])
    return 1.0 / (d @ p)


POLICIES = {'drf': drf, 'asset': asset, 'ceei': ceei}


def useful(t_stated, d_stated, d_true):
    x = t_stated * d_stated
    return (x / d_true).min()


def window(path, liars=20):
    z = np.load(path)
    C = np.array([6644.8, 5900.2])  # whole-cell capacity (machines.npz sums)
    n_users = z['user'].max() + 1
    cnt = np.bincount(z['user'], minlength=n_users)
    d = np.stack([np.bincount(z['user'], z['cpu'], n_users),
                  np.bincount(z['user'], z['mem'], n_users)], 1) / cnt[:, None] / C
    n = len(d)
    part = (1.0 / n) / d.max(1)     # tasks from a static 1/n partition
    top = np.argsort(-cnt)[:liars]
    out = {'users': int(n)}
    for name, pol in POLICIES.items():
        t = pol(d)
        use = (t[:, None] * d).sum(0)
        si = t / part
        gains = []
        for i in top:
            base = t[i]
            best = 1.0
            for a in GRID:
                for b in GRID:
                    if a == 1 and b == 1:
                        continue
                    d2 = d.copy(); d2[i] = d[i] * [a, b]
                    t2 = pol(d2)
                    best = max(best, useful(t2[i], d2[i], d[i]) / base)
            gains.append(best)
        # Small-n version: only the 4 largest users share the cluster.
        q = np.argsort(-cnt)[:4]
        dq = d[q]
        tq = pol(dq)
        gq = []
        for j in range(4):
            best = 1.0
            for a in GRID:
                for b in GRID:
                    d2 = dq.copy(); d2[j] = dq[j] * [a, b]
                    best = max(best, useful(pol(d2)[j], d2[j], dq[j]) / tq[j])
            gq.append(best)
        out[name] = {
            'util_cpu': float(use[0]), 'util_mem': float(use[1]),
            'si_violations': int((si < 1 - 1e-9).sum()),
            'si_worst': float(si.min()),
            'max_gain_top20': float(max(gains)),
            'n_gain_top20': int(sum(g > 1 + 1e-6 for g in gains)),
            'max_gain_4users': float(max(gq)),
        }
    return out


if __name__ == '__main__':
    arr, dest = sys.argv[1], sys.argv[2]
    res = {}
    for f in sorted(os.listdir(arr)):
        if f.startswith('w'):
            res[f[1:4]] = window(os.path.join(arr, f))
            print(f[1:4], json.dumps(res[f[1:4]]), flush=True)
    json.dump(res, open(dest, 'w'), indent=1)
