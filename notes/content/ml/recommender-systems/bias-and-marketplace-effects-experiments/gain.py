"""Is the new model better than the old one? Five estimates of the gain.

Same bandit as ope.py: 899 held-out digit images, the old model behind
epsilon-greedy exploration. Two new models are judged on the same logs:

  better   the 16-feature classifier, right on 94.3% of the images
  worse    the same choices where it agrees with the old model; where they
           differ, a wrong label (the lowest that isn't the old model's)

Every estimate is of V(new) - V(old), both estimated from the log.

  ips      mean of (1[shown = new] - 1[shown = old]) / p * reward
  snips    SNIPS(new) - SNIPS(old)
  dm       reward model's mean for new minus its mean for old
  dr       doubly robust, new minus old
  differ   snips on the rows where the models differ, times their share;
           undefined when no such row shows the new model's choice

A log is blind to a new model when no row shows that model's choice in a
place where it differs from the old one.

  python gain.py grid   --reps 2000    # -> results-gain.json
  python gain.py splits --reps 1000    # -> results-gain-splits.json
  python gain.py why    --reps 500     # -> results-gain-why.json, seconds
  python gain.py rivals --reps 2000    # -> results-gain-rivals.json
"""
import argparse
import json
import sys

import numpy as np

import ope
from prep import from_json, make

NAMES = ["ips", "snips", "dm", "dr", "differ"]
EPS = [0.01, 0.02, 0.05, 0.1, 0.2]
NS = [1000, 5000, 20000]


def worse_model(m):
    w = m["cand"].copy()
    for k in np.nonzero(m["cand"] != m["prod"])[0]:
        w[k] = next(c for c in range(10) if c not in (m["y"][k], m["prod"][k]))
    return w


def reward_model(Phi, i, a, r):
    """Cross-fitted ridge per action; returns n x 10 predictions."""
    n = len(i)
    fold = np.arange(n) % 2
    out = np.zeros((n, 10))
    for f in (0, 1):
        for act in range(10):
            s = (fold != f) & (a == act)
            A = Phi[i[s]]
            G = A.T @ A + ope.LAM * np.eye(A.shape[1])
            out[fold == f, act] = Phi[i[fold == f]] @ np.linalg.solve(G, A.T @ r[s])
    return out


def ratio(w, r):
    return (w * r).sum() / w.sum() if w.sum() > 0 else np.nan


def one_log(m, Phi, eps, n, news, rng):
    i, a = ope.draw_log(m, eps, n, rng)
    r = (a == m["y"][i]).astype(float)
    old = m["prod"][i]
    p = np.where(a == old, 1 - eps + eps / 10, eps / 10)
    R = reward_model(Phi, i, a, r)
    t = np.arange(n)
    w_old = (a == old) / p
    res = []
    for model in news:
        new = model[i]
        d = new != old
        w = (a == new) / p
        diff = w - w_old
        each = diff * r
        q = R[t, new] - R[t, old]
        res.append({
            "ips": each.mean(),
            "snips": ratio(w, r) - ratio(w_old, r),
            "dm": q.mean(),
            "dr": (q + diff * (r - R[t, a])).mean(),
            "differ": d.mean() * (ratio(w[d], r[d]) - ratio(w_old[d], r[d])),
            "se": each.std(ddof=1) / np.sqrt(n),
            "neff": w.sum() ** 2 / (w * w).sum(),
            "rows": int((d & (a == new)).sum()),
            "weight": w.mean(),           # 1 on average over all logs
            "dm_old": (d * R[t, old]).mean(),  # the two halves of dm, where
            "dm_new": (d * R[t, new]).mean(),  # the models differ
        })
    return res


def simulate(m, eps, n, reps, seed):
    Phi = ope.features(m)
    worse = worse_model(m)
    news = {"better": m["cand"], "worse": worse}
    acc = lambda c: float((c == m["y"]).mean())
    rng = np.random.default_rng(seed)
    logs = [one_log(m, Phi, eps, n, list(news.values()), rng) for _ in range(reps)]
    out = {"eps": eps, "n": n, "reps": reps,
           "differ": float((m["cand"] != m["prod"]).mean())}
    for j, (name, c) in enumerate(news.items()):
        truth = acc(c) - acc(m["prod"])
        col = {k: np.array([x[j][k] for x in logs]) for k in logs[0][j]}
        blind = col["rows"] == 0
        o = {"truth": truth, "blind": float(blind.mean()),
             "neff_blind": float(col["neff"][blind].mean()) if blind.any() else None,
             "neff_seen": float(col["neff"][~blind].mean()) if (~blind).any() else None,
             "covered": float((np.abs(col["ips"] - truth) < 1.96 * col["se"]).mean()),
             "se_blind": float(col["se"][blind].mean()) if blind.any() else None,
             "covered_blind": float((np.abs(col["ips"] - truth) < 1.96 * col["se"])[blind].mean()) if blind.any() else None}
        for k in NAMES:
            x, ok = col[k], np.isfinite(col[k])
            e = x[ok] - truth
            o[k] = {
                "bias": float(e.mean()), "sd": float(x[ok].std(ddof=1)),
                "rmse": float(np.sqrt((e ** 2).mean())),
                "undefined": float((~ok).mean()),
                "positive": float((x[ok] > 0).sum() / reps),
                "positive_blind": float((x[blind & ok] > 0).mean()) if (blind & ok).any() else None,
                "mean_blind": float(x[blind & ok].mean()) if (blind & ok).any() else None,
                "sd_blind": float(x[blind & ok].std()) if (blind & ok).any() else None,
            }
        out[name] = o
    return out


def why(m, reps, seed=0):
    """What gives a blind log away, and what SNIPS and the direct method get
    wrong on one: 5% random answers, 1,000 rows. dm_ and true_ are the
    predicted and the true rewards where the models differ, as shares of all
    images; their differences are the direct method's gain and the truth."""
    Phi, news = ope.features(m), {"better": m["cand"], "worse": worse_model(m)}
    rng = np.random.default_rng(seed)
    logs = [one_log(m, Phi, 0.05, 1000, list(news.values()), rng) for _ in range(reps)]
    out = {"reps": reps, "accuracy_old": float((m["prod"] == m["y"]).mean())}
    for j, (name, c) in enumerate(news.items()):
        col = {k: np.array([x[j][k] for x in logs]) for k in logs[0][j]}
        blind, d = col["rows"] == 0, c != m["prod"]
        span = lambda x: [round(float(f(x)), 3) for f in (np.min, np.mean, np.max)]
        out[name] = {
            "accuracy_where_models_agree": float((c == m["y"])[~d].mean()),
            "average_weight_blind": span(col["weight"][blind]), "average_weight_seen": span(col["weight"][~blind]),
            "true_old": float((d & (m["prod"] == m["y"])).mean()), "true_new": float((d & (c == m["y"])).mean()),
            "dm_old": float(col["dm_old"][blind].mean()), "dm_new": float(col["dm_new"][blind].mean()),
        }
    return out


def rivals(m, reps, seed=0):
    """Two more trained models, on 3 and 8 principal components, beside the
    better one's 16 and the made-up worse one: 5% random answers. "rule" ships
    when "differ" is above share / sqrt(rows). "prefers_8" is how often an
    estimator puts the 8-component model above the 16-component one; a log
    where it gives no answer for either counts as no."""
    Phi = ope.features(m)
    news = {"3": make(0, 3)["cand"], "8": make(0, 8)["cand"], "16": m["cand"], "worse": worse_model(m)}
    assert (make(0)["cand"] == m["cand"]).all()
    out = []
    for n in NS:
        rng = np.random.default_rng(seed + n)
        logs = [one_log(m, Phi, 0.05, n, list(news.values()), rng) for _ in range(reps)]
        o = {"eps": 0.05, "n": n, "reps": reps}
        col = {name: {k: np.array([x[j][k] for x in logs]) for k in logs[0][j]} for j, name in enumerate(news)}
        for name, c in news.items():
            share = float((c != m["prod"]).mean())
            x = col[name]
            rule = np.nan_to_num(x["differ"], nan=-1) > share / np.sqrt(np.maximum(x["rows"], 1))
            o[name] = {"truth": float((c == m["y"]).mean() - (m["prod"] == m["y"]).mean()), "differ_share": share,
                       "says_better": {k: float((x[k] > 0).mean()) for k in NAMES}, "rule": float(rule.mean()),
                       "mean": {k: float(np.nanmean(x[k])) for k in NAMES}}
        o["prefers_8"] = {k: float((col["8"][k] > col["16"][k]).mean()) for k in NAMES}
        out.append(o)
        print(json.dumps(o), flush=True)
    return out


def show(s):
    print(f"eps {s['eps']} n {s['n']}", s.get("split", ""))
    for m in ("better", "worse"):
        o = s[m]
        f = lambda v: "   -  " if v is None else f"{100 * v:+6.1f}"
        print(f"  {m:6} truth {f(o['truth'])} blind {o['blind']:.3f} neff {o['neff_blind']} / {o['neff_seen']} CI covers {o['covered']:.3f} blind {o['covered_blind']}, se blind {o['se_blind']}")
        for k in NAMES:
            e = o[k]
            print(f"    {k:6} bias {f(e['bias'])} sd {f(e['sd'])} rmse {f(e['rmse'])} says better {e['positive']:.3f} blind: {f(e['mean_blind'])} sd {f(e['sd_blind'])} says better {e['positive_blind']} undefined {e['undefined']:.3f}", flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["grid", "splits", "why", "rivals"])
    ap.add_argument("--reps", type=int, default=2000)
    a = ap.parse_args()
    rows = []
    if a.cmd == "grid":
        m = from_json(json.load(open("ope-digits.json")))
        for k, (e, n) in enumerate((e, n) for n in NS for e in EPS):
            rows.append(simulate(m, e, n, a.reps, 9000 + k)); show(rows[-1])
        json.dump({"rows": rows}, open("results-gain.json", "w"), indent=1)
    elif a.cmd == "why":
        res = why(from_json(json.load(open("ope-digits.json"))), a.reps)
        json.dump(res, open("results-gain-why.json", "w"), indent=1); print(json.dumps(res, indent=1))
    elif a.cmd == "rivals":
        res = rivals(from_json(json.load(open("ope-digits.json"))), a.reps)
        json.dump({"rows": res}, open("results-gain-rivals.json", "w"), indent=1)
    else:
        for split in range(5):
            rows.append(simulate(make(split), 0.05, 1000, a.reps, 100 + split) | {"split": split}); show(rows[-1])
        json.dump({"rows": rows}, open("results-gain-splits.json", "w"), indent=1)
