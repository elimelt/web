"""Summarizes raw/*.csv into summary.json and fits the alpha-beta model.

For every N the paced medians are fitted by weighted least squares (weights
1/T, i.e. relative error) to

  ring: T = 2(N-1) * alpha_ring + (2(N-1)/N) * S / B
  tree: T = 2 log2(N) * alpha_tree + 2 log2(N) * S / B

with one B shared by both algorithms and one alpha per algorithm. The
predicted crossover is the S at which the two fitted lines are equal; the
measured crossover is interpolated (log-log) between the two sizes where the
sign of T_ring - T_tree changes. The crossover "from two" keeps the delays and
the B fitted for N = 2, to see how much of its movement the step counts explain.

  python3 summarize.py
"""

import csv
import glob
import json
import math
import statistics as st

import numpy as np


def load():
    data = {}
    for path in sorted(glob.glob("raw/*.csv")):
        mode = "paced" if "/paced" in path else "unpaced"
        with open(path) as f:
            for row in csv.DictReader(f):
                assert row["ok"] == "1", (path, row)
                key = (mode, int(row["n"]), row["algo"], int(row["size"]))
                data.setdefault(key, []).append((int(row["launch"]), float(row["seconds"])))
    return data


def shape(algo, n, size):
    if algo == "ring":
        return 2 * (n - 1), 2 * (n - 1) / n * size
    lg = n.bit_length() - 1
    return 2 * lg, 2 * lg * size


def fit(n, med):
    rows, rhs, w = [], [], []
    for (algo, size), t in med.items():
        steps, vol = shape(algo, n, size)
        rows.append([steps if algo == "ring" else 0, steps if algo == "tree" else 0, vol])
        rhs.append(t)
        w.append(1 / t)
    a, b, wv = np.array(rows), np.array(rhs), np.array(w)
    coef, *_ = np.linalg.lstsq(a * wv[:, None], b * wv, rcond=None)
    pred = a @ coef
    rel = (pred - b) / b
    return {"alpha_ring_us": coef[0] * 1e6, "alpha_tree_us": coef[1] * 1e6, "B_MBps": 1e-6 / coef[2],
            "max_abs_rel_err": float(np.max(np.abs(rel))), "rms_rel_err": float(np.sqrt(np.mean(rel**2)))}


def crossover_pred(n, f):
    sr, _ = shape("ring", n, 1)
    stt, _ = shape("tree", n, 1)
    vr = shape("ring", n, 1)[1]
    vt = shape("tree", n, 1)[1]
    num = sr * f["alpha_ring_us"] * 1e-6 - stt * f["alpha_tree_us"] * 1e-6
    den = (vt - vr) / (f["B_MBps"] * 1e6)
    return num / den if den > 0 else None


def crossover_meas(sizes, ring, tree):
    d = [math.log(r / t) for r, t in zip(ring, tree)]
    for i in range(len(d) - 1):
        if d[i] > 0 >= d[i + 1]:
            x0, x1 = math.log(sizes[i]), math.log(sizes[i + 1])
            return math.exp(x0 + (x1 - x0) * d[i] / (d[i] - d[i + 1]))
    return None


def main():
    data = load()
    out = {"note": "times in seconds; median, min, max over all runs of all launches; launch_medians = median of each launch", "groups": []}
    for mode in ("paced", "unpaced"):
        for n in sorted({k[1] for k in data if k[0] == mode}):
            sizes = sorted({k[3] for k in data if k[0] == mode and k[1] == n})
            g = {"mode": mode, "n": n, "sizes": sizes}
            med = {}
            for algo in ("ring", "tree"):
                ms, lo, hi, spread = [], [], [], []
                for s in sizes:
                    v = data[(mode, n, algo, s)]
                    ts = [t for _, t in v]
                    ms.append(st.median(ts)); lo.append(min(ts)); hi.append(max(ts))
                    lm = [st.median([t for l, t in v if l == L]) for L in sorted({l for l, _ in v})]
                    spread.append(max(lm) / min(lm) - 1)
                    med[(algo, s)] = st.median(ts)
                g[algo] = {"median": ms, "min": lo, "max": hi, "launch_spread": spread, "runs": len(data[(mode, n, algo, sizes[0])])}
            g["measured_crossover_bytes"] = crossover_meas(sizes, g["ring"]["median"], g["tree"]["median"])
            if mode == "paced":
                f = fit(n, med)
                g["fit"] = f
                g["predicted_crossover_bytes"] = crossover_pred(n, f)
                two = f if n == 2 else two
                g["crossover_from_two_bytes"] = crossover_pred(n, two)
            out["groups"].append(g)
    with open("summary.json", "w") as fh:
        json.dump(out, fh, indent=1)
    for g in out["groups"]:
        print(g["mode"], "N =", g["n"], "fit:", {k: round(v, 3) for k, v in g.get("fit", {}).items()},
              "crossover meas:", g["measured_crossover_bytes"], "pred:", g.get("predicted_crossover_bytes"),
              "from two:", g.get("crossover_from_two_bytes"))
        for i, s in enumerate(g["sizes"]):
            print(f"  {s:>8}  ring {g['ring']['median'][i]*1e3:9.3f} ms  tree {g['tree']['median'][i]*1e3:9.3f} ms  "
                  f"spread r {g['ring']['launch_spread'][i]*100:4.1f}% t {g['tree']['launch_spread'][i]*100:4.1f}%")


if __name__ == "__main__":
    main()
