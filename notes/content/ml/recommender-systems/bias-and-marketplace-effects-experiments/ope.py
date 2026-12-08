"""Off-policy evaluation on the digits bandit: naive mean, IPS, SNIPS, DM, DR.

Logging policy: epsilon-greedy around the production model,
    pi0(a|x) = (1 - eps) * [a == prod(x)] + eps / K.
Target policy: the candidate model, greedy, pi(a|x) = [a == cand(x)].
True value V(pi): the candidate model's accuracy on the N contexts (exact,
because every context's label is known). Contexts are drawn uniformly with
replacement from the N held-out images.

Reward model for DM and DR: one ridge regression per action on the quantized
PCA features plus an intercept (lambda = 1, intercept penalized), cross-fitted
on two folds (row t is in fold t mod 2; each fold's rows are predicted by the
model fitted on the other fold).

  python ope.py grid  --reps 1000            # split 0, full grid -> results-grid.json
  python ope.py splits --reps 500            # splits 0-4, three settings -> results-splits.json
  python ope.py toy                          # exact enumeration of the two-action toy
  python ope.py fixture                      # logs + estimates for the JS test
"""
import argparse, json, sys, time
from math import comb
import numpy as np
from prep import from_json, make

LAM = 1.0
EPS = [0, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0]
NS = [100, 200, 500, 1000, 2000, 5000]
NAMES = ["naive", "ips", "snips", "dm", "dr"]


def features(m):
    q = m["q"].astype(np.float64) / m.get("scale", 40)
    return np.hstack([q, np.ones((len(q), 1))])


def draw_log(m, eps, n, rng):
    K, N = 10, len(m["y"])
    i = rng.integers(0, N, n)
    explore = rng.random(n) < eps
    a = np.where(explore, rng.integers(0, K, n), m["prod"][i])
    return i, a


def estimate(m, Phi, eps, i, a, lam=LAM):
    """All five estimates for one log. i: context indices, a: logged actions."""
    K = 10
    n = len(i)
    p0 = (1 - eps) * (a == m["prod"][i]) + eps / K
    r = (a == m["y"][i]).astype(np.float64)
    w = (a == m["cand"][i]) / p0
    sw = w.sum()
    fold = np.arange(n) % 2
    rhat_a = np.zeros(n)
    rhat_pi = np.zeros(n)
    tgt = m["cand"][i]
    for f in (0, 1):
        tr, te = fold != f, fold == f
        for act in range(K):
            sel = tr & (a == act)
            A = Phi[i[sel]]
            beta = np.linalg.solve(A.T @ A + lam * np.eye(A.shape[1]), A.T @ r[sel])
            pe = Phi[i[te]] @ beta
            rhat_a[te] = np.where(a[te] == act, pe, rhat_a[te])
            rhat_pi[te] = np.where(tgt[te] == act, pe, rhat_pi[te])
    return {
        "naive": r.mean(),
        "ips": (w * r).mean(),
        "snips": (w * r).sum() / sw if sw > 0 else float("nan"),
        "dm": rhat_pi.mean(),
        "dr": (rhat_pi + w * (r - rhat_a)).mean(),
        "neff": sw * sw / (w * w).sum() if sw > 0 else 0.0,
        "maxw": float(w.max()),
    }


def summarize(m, Phi, eps, n, reps, seed):
    rng = np.random.default_rng(seed)
    V = float((m["cand"] == m["y"]).mean())
    Vlog = float((1 - eps) * (m["prod"] == m["y"]).mean() + eps / 10)
    rows = [estimate(m, Phi, eps, *draw_log(m, eps, n, rng)) for _ in range(reps)]
    out = {"eps": eps, "n": n, "reps": reps, "V": V, "Vlog": Vlog,
           "neff_mean": float(np.mean([r["neff"] for r in rows])),
           "neff_median": float(np.median([r["neff"] for r in rows]))}
    for k in NAMES:
        x = np.array([r[k] for r in rows])
        ok = x[np.isfinite(x)]
        out[k] = {"mean": float(ok.mean()), "bias": float(ok.mean() - V), "sd": float(ok.std(ddof=1)),
                  "rmse": float(np.sqrt(((ok - V) ** 2).mean())), "se_bias": float(ok.std(ddof=1) / np.sqrt(len(ok))),
                  "p05": float(np.quantile(ok, 0.05)), "p95": float(np.quantile(ok, 0.95)),
                  "undefined": int(len(x) - len(ok))}
    return out


def load0():
    return from_json(json.load(open("ope-digits.json")))


def cmd_grid(reps):
    m = load0(); Phi = features(m)
    res = []
    t0 = time.time()
    for ei, eps in enumerate(EPS):
        for ni, n in enumerate(NS):
            s = summarize(m, Phi, eps, n, reps, seed=1000 + 10 * ei + ni)
            res.append(s)
            print(f"eps={eps:<5} n={n:<5} V={s['V']:.4f} " + " ".join(
                f"{k}:{s[k]['bias']:+.3f}/{s[k]['sd']:.3f}" for k in NAMES) + f" neff={s['neff_mean']:.0f}", flush=True)
    json.dump({"reps": reps, "lambda": LAM, "seconds": round(time.time() - t0, 1), "grid": res},
              open("results-grid.json", "w"), indent=1)


def cmd_splits(reps):
    res = []
    for split in range(5):
        m = make(split); Phi = features(m)
        for eps in (0.0, 0.05, 0.2, 1.0):
            s = summarize(m, Phi, eps, 1000, reps, seed=77 + split)
            s["split"] = split
            res.append(s)
            print(f"split {split} eps={eps} V={s['V']:.4f} " + " ".join(
                f"{k}:{s[k]['bias']:+.3f}/{s[k]['rmse']:.3f}" for k in NAMES) + f" neff={s['neff_mean']:.0f}", flush=True)
    json.dump({"reps": reps, "n": 1000, "rows": res}, open("results-splits.json", "w"), indent=1)


def cmd_toy():
    """Two actions, pi0 = (0.9, 0.1), r = (0, 1), target always a2, rhat = (0.2, 0.6).
    k ~ Binomial(n, 0.1) rows of a2. Exact mean and variance by enumeration."""
    out = {}
    for n in (5, 10, 50):
        pk = [comb(n, k) * 0.1 ** k * 0.9 ** (n - k) for k in range(n + 1)]
        ips = [10 * k / n for k in range(n + 1)]
        dr = [0.6 + 10 * k * 0.4 / n for k in range(n + 1)]
        snips = [1.0 if k > 0 else None for k in range(n + 1)]
        E = lambda f: sum(p * v for p, v in zip(pk, f))
        Var = lambda f: E([v * v for v in f]) - E(f) ** 2
        out[n] = {"E_ips": E(ips), "Var_ips": Var(ips), "E_dr": E(dr), "Var_dr": Var(dr),
                  "P_snips_undefined": pk[0],
                  "closed_Var_ips": 100 * 0.1 * 0.9 / n, "closed_Var_dr": 16 * 0.1 * 0.9 / n}
        print(n, {k: round(v, 6) for k, v in out[n].items()})
    json.dump(out, open("results-toy.json", "w"), indent=1)


def cmd_fixture():
    m = load0(); Phi = features(m)
    cases = []
    for j, (eps, n) in enumerate([(0.0, 60), (0.05, 200), (0.2, 150), (1.0, 120), (0.01, 400)]):
        rng = np.random.default_rng(500 + j)
        i, a = draw_log(m, eps, n, rng)
        e = estimate(m, Phi, eps, i, a)
        cases.append({"eps": eps, "ctx": i.tolist(), "act": a.tolist(), **{k: e[k] for k in NAMES + ["neff"]}})
    json.dump(cases, open(sys.argv[2], "w"), separators=(",", ":"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("out", nargs="?")
    ap.add_argument("--reps", type=int, default=1000)
    a = ap.parse_args()
    {"grid": lambda: cmd_grid(a.reps), "splits": lambda: cmd_splits(a.reps), "toy": cmd_toy, "fixture": cmd_fixture}[a.cmd]()
