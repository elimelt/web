"""Experiments for the note on He et al. (2014), run on the Open Bandit Dataset sample.

    python run.py models   # E1: LR vs trees vs hybrid, NE per seed
    python run.py groups   # E2: historical vs contextual feature groups (LR)
    python run.py sample   # E3: negative downsampling sweep + recalibration (figure data)

Each seed s uses StratifiedKFold(5, shuffle=True, random_state=s); every metric is
computed on the pooled out-of-fold predictions for all 60,000 impressions.
"""
import json, sys, os, time, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sklearn.model_selection import StratifiedKFold
from sklearn.metrics import roc_auc_score
from common import load, GROUPS, ne, calibration, recalibrate
from models import raw_design, fit_trees, tree_input, leaf_onehot, fit_lr
import scipy.sparse as sp

SEEDS = [0, 1, 2, 3, 4]
C_LR, C_HYB_SAME, C_HYB_SPLIT, N_TREES = 0.01, 1e-3, 1e-2, 200
RATES = [1.0, 0.5, 0.2, 0.1, 0.05, 0.025, 0.01]
BIN = 0.05  # logit bin width for the figure's histograms
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results")

def folds(d, seed):
    return list(StratifiedKFold(5, shuffle=True, random_state=seed).split(d, d.click.to_numpy()))

def summary(y, p):
    return {"ne": float(ne(y, p)), "cal": float(calibration(y, p)), "auc": float(roc_auc_score(y, p))}

def rowloss(y, p):
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))

def paired(y, preds, a, b, draws=1000):
    """Is a really ahead of b? Impressions drawn again with replacement; per draw the mean over the splits."""
    b_rate = y.mean(); h = rowloss(y, b_rate).mean()
    diff = np.mean([rowloss(y, p[a]) - rowloss(y, p[b]) for p in preds], 0) / h
    rng = np.random.default_rng(0); nes, aucs = [], []
    for _ in range(draws):
        i = rng.integers(len(y), size=len(y))
        nes.append(diff[i].mean())
        aucs.append(np.mean([roc_auc_score(y[i], p[a][i]) - roc_auc_score(y[i], p[b][i]) for p in preds]))
    return {k: {"mean": float(np.mean(v)), "low": float(np.quantile(v, 0.025)), "high": float(np.quantile(v, 0.975))}
            for k, v in (("ne", nes), ("auc", aucs))}

def e_models(d):
    cats, nums = GROUPS["all"]
    y = d.click.to_numpy(); rows = []; preds = []
    for seed in SEEDS:
        pred = {k: np.zeros(len(d)) for k in ["lr", "trees", "hybrid_same", "hybrid_split"]}
        for f, (tri, tei) in enumerate(folds(d, seed)):
            tr, te = d.iloc[tri], d.iloc[tei]
            Xtr, Xte = raw_design(tr, te, cats, nums)
            pred["lr"][tei] = fit_lr(Xtr, tr.click, C_LR).predict_proba(Xte)[:, 1]
            m, ct = fit_trees(tr, cats, nums, N_TREES, seed)
            xtr, xte = tree_input(tr, cats, nums, ct), tree_input(te, cats, nums, ct)
            pred["trees"][tei] = m.predict(xte)
            Ltr, Lte = leaf_onehot(m, xtr, xte)
            pred["hybrid_same"][tei] = fit_lr(Ltr, tr.click, C_HYB_SAME).predict_proba(Lte)[:, 1]
            half = np.random.default_rng(1000 * seed + f).random(len(tr)) < 0.5
            A, B = tr[half], tr[~half]
            m2, ct2 = fit_trees(A, cats, nums, N_TREES, seed)
            LB, Lte2 = leaf_onehot(m2, tree_input(B, cats, nums, ct2), tree_input(te, cats, nums, ct2))
            pred["hybrid_split"][tei] = fit_lr(LB, B.click, C_HYB_SPLIT).predict_proba(Lte2)[:, 1]
        row = {"seed": seed, **{k: summary(y, v) for k, v in pred.items()}}
        print(json.dumps(row), flush=True); rows.append(row); preds.append(pred)
    gaps = {f"{a} minus lr": paired(y, preds, a, "lr") for a in ("hybrid_split", "trees", "hybrid_same")}
    print(json.dumps(gaps, indent=1))
    return {"config": {"C_lr": C_LR, "C_hybrid_same": C_HYB_SAME, "C_hybrid_split": C_HYB_SPLIT, "n_trees": N_TREES}, "rows": rows, "gaps": gaps}

def e_groups(d):
    y = d.click.to_numpy(); rows = []
    for seed in SEEDS:
        pred = {g: np.zeros(len(d)) for g in GROUPS}
        for tri, tei in folds(d, seed):
            tr, te = d.iloc[tri], d.iloc[tei]
            for g, (cats, nums) in GROUPS.items():
                Xtr, Xte = raw_design(tr, te, cats, nums)
                pred[g][tei] = fit_lr(Xtr, tr.click, C_LR).predict_proba(Xte)[:, 1]
        row = {"seed": seed, **{g: summary(y, v) for g, v in pred.items()}}
        print(json.dumps(row), flush=True); rows.append(row)
    return {"config": {"C_lr": C_LR}, "rows": rows}

def downsample(tr, w, rng):
    keep = (tr.click.to_numpy() == 1) | (rng.random(len(tr)) < w)
    return tr[keep]

def e_sample(d):
    cats, nums = GROUPS["all"]
    y = d.click.to_numpy(); rows = []; hist = []
    for w in RATES:
        for seed in SEEDS:
            p = np.zeros(len(d)); ntrain = []
            for f, (tri, tei) in enumerate(folds(d, seed)):
                tr = downsample(d.iloc[tri], w, np.random.default_rng(10_000 * seed + 100 * f + 7))
                te = d.iloc[tei]
                Xtr, Xte = raw_design(tr, te, cats, nums)
                p[tei] = fit_lr(Xtr, tr.click, C_LR).predict_proba(Xte)[:, 1]
                ntrain.append(len(tr))
            q = recalibrate(p, w)
            row = {"w": w, "seed": seed, "train_rows_mean": float(np.mean(ntrain)),
                   "raw": summary(y, p), "recal": summary(y, q)}
            print(json.dumps(row), flush=True); rows.append(row)
            # histogram of logit(p) for the figure: bin index -> [impressions, clicks]
            z = np.log(p / (1 - p)); b = np.floor(z / BIN).astype(int)
            lo, hi = int(b.min()), int(b.max())
            n = np.bincount(b - lo, minlength=hi - lo + 1); k = np.bincount(b - lo, weights=y, minlength=hi - lo + 1)
            hist.append({"w": w, "seed": seed, "rows": round(float(np.mean(ntrain)), 1), "lo": lo, "n": n.astype(int).tolist(), "k": k.astype(int).tolist()})
    return {"config": {"C_lr": C_LR, "rates": RATES, "bin": BIN}, "rows": rows}, {"bin": BIN, "rates": RATES, "seeds": SEEDS, "hist": hist}

if __name__ == "__main__":
    what = sys.argv[1]; d = load(); os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    if what == "models": res = e_models(d)
    elif what == "groups": res = e_groups(d)
    elif what == "sample":
        res, fig = e_sample(d)
        with open(os.path.join(OUT, "figure-hist.json"), "w") as fh: json.dump(fig, fh, separators=(",", ":"))
    res["elapsed_s"] = round(time.time() - t0, 1)
    with open(os.path.join(OUT, f"{what}.json"), "w") as fh: json.dump(res, fh, indent=1)
