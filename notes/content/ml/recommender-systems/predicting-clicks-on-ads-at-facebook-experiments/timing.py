"""E4: wall-clock training time vs negative downsampling rate w.

Seed 0, fold 0 of the 5-fold split; for each w the same downsampled training set is
fitted REPS times (after one untimed warm-up fit) with single-threaded LR (lbfgs) and
single-threaded LightGBM (200 trees). Run pinned:
    flock /tmp/locks/bench.lock taskset -c 2,3 python timing.py
"""
import json, os, sys, time, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import load, GROUPS
from models import raw_design, fit_trees, fit_lr
from run import folds, downsample, RATES, C_LR, N_TREES, OUT

REPS = 5
d = load(); cats, nums = GROUPS["all"]
tri, tei = folds(d, 0)[0]
rows = []
for w in RATES:
    tr = downsample(d.iloc[tri], w, np.random.default_rng(7))
    Xtr, _ = raw_design(tr, d.iloc[tei], cats, nums)
    out = {"w": w, "rows": len(tr), "lr_s": [], "trees_s": []}
    fit_lr(Xtr, tr.click, C_LR); fit_trees(tr, cats, nums, N_TREES, 0)
    for _ in range(REPS):
        t = time.perf_counter(); fit_lr(Xtr, tr.click, C_LR); out["lr_s"].append(time.perf_counter() - t)
        t = time.perf_counter(); fit_trees(tr, cats, nums, N_TREES, 0); out["trees_s"].append(time.perf_counter() - t)
    print(json.dumps(out), flush=True); rows.append(out)
with open(os.path.join(OUT, "timing.json"), "w") as fh:
    json.dump({"reps": REPS, "rows": rows}, fh, indent=1)
