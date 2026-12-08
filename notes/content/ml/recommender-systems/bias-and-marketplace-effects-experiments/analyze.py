"""Derived numbers for the note, from ope-digits.json and fresh simulations.

  python analyze.py      # -> results-analysis.json
"""
import json
import numpy as np
import ope

m = ope.load0(); Phi = ope.features(m)
y, prod, cand = m["y"], m["prod"], m["cand"]
agree = prod == cand
out = {
    "V": float((cand == y).mean()),
    "acc_prod": float((prod == y).mean()),
    "agree_frac": float(agree.mean()),
    # value the target earns on contexts where it disagrees with the logger
    "V_from_disagree": float((~agree & (cand == y)).mean()),
    # eps = 0 limits: IPS -> P(agree & correct); SNIPS -> P(correct | agree)
    "ips_limit_eps0": float((agree & (cand == y)).mean()),
    "snips_limit_eps0": float((cand == y)[agree].mean()),
}
# How often does a log contain no row that carries the disagreement contexts?
rng = np.random.default_rng(4242)
eps, n, reps = 0.05, 1000, 1000
rows = []
for _ in range(reps):
    i, a = ope.draw_log(m, eps, n, rng)
    e = ope.estimate(m, Phi, eps, i, a)
    big = int(((a == cand[i]) & ~agree[i]).sum())
    rows.append((big, e["ips"], e["neff"], e["dr"], e["snips"]))
r = np.array(rows)
none = r[:, 0] == 0
out["eps0.05_n1000"] = {
    "reps": reps,
    "frac_logs_without_disagree_rows": float(none.mean()),
    "expected_frac_poisson": float(np.exp(-n * (~agree).mean() * eps / 10)),
    "ips_mean_without": float(r[none, 1].mean()), "neff_mean_without": float(r[none, 2].mean()),
    "ips_mean_with": float(r[~none, 1].mean()), "neff_mean_with": float(r[~none, 2].mean()),
    "dr_mean_without": float(r[none, 3].mean()), "snips_mean_without": float(r[none, 4].mean()),
}
print(json.dumps(out, indent=1))
json.dump(out, open("results-analysis.json", "w"), indent=1)
