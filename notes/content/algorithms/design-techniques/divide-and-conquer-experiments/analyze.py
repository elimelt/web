"""Summarizes the raw timing runs into summary.json and prints the numbers the note cites.

    python3 analyze.py

For CPython's int multiplication, fits log(seconds) = e log(digits) + c by
least squares in each run, over the schoolbook range (18 to 70 digits) and
the Karatsuba range (274 to 69,906 digits, all sizes at least 4x the
cutoff), and reports the median exponent over runs with its min and max.
For the pure-Python implementations, reports per-size medians over runs,
the crossover, and the best cutoff.
"""
import csv
import glob
import json
import math
import os
import statistics as st

here = os.path.dirname(os.path.abspath(__file__))


def rows(path):
    with open(path) as f:
        return list(csv.DictReader(line for line in f if not line.startswith("#")))


def fit(xs, ys):
    lx = [math.log(x) for x in xs]
    ly = [math.log(y) for y in ys]
    mx, my = st.mean(lx), st.mean(ly)
    return sum((a - mx) * (b - my) for a, b in zip(lx, ly)) / sum((a - mx) ** 2 for a in lx)


summary = {}

# --- CPython int * int ------------------------------------------------------
runs = [rows(p) for p in sorted(glob.glob(os.path.join(here, "raw/cpython_mul_run*.csv")))]
sizes = [(int(r["bits"]), int(r["digits"])) for r in runs[0]]
times = {b: [float(run[i]["seconds"]) for run in runs] for i, (b, _) in enumerate(sizes)}
ranges = {"schoolbook": (18, 70), "karatsuba": (274, 70000)}
fits = {}
for name, (lo, hi) in ranges.items():
    per_run = []
    for run in runs:
        pts = [(int(r["digits"]), float(r["seconds"])) for r in run if lo <= int(r["digits"]) <= hi]
        per_run.append(fit([p[0] for p in pts], [p[1] for p in pts]))
    fits[name] = {
        "digits": [lo, hi],
        "points": len(pts),
        "exponent_median": round(st.median(per_run), 3),
        "exponent_min": round(min(per_run), 3),
        "exponent_max": round(max(per_run), 3),
    }
# slope per octave, from per-size medians
med = [(d, st.median(times[b])) for b, d in sizes]
for name, (lo, hi) in ranges.items():
    pts = [(d, t) for d, t in med if lo <= d <= hi]
    fits[name]["exponent_of_medians"] = round(fit([p[0] for p in pts], [p[1] for p in pts]), 3)
octave = []
for i in range(len(med) - 4):
    (d0, t0), (d1, t1) = med[i], med[i + 4]
    octave.append({"digits_from": d0, "digits_to": d1, "slope": round(math.log(t1 / t0) / math.log(d1 / d0), 3)})
summary["cpython"] = {
    "runs": len(runs),
    "fits": fits,
    "octave_slopes": octave,
    "median_seconds": [
        {"bits": b, "digits": d, "median": st.median(times[b]), "min": min(times[b]), "max": max(times[b])} for b, d in sizes
    ],
}

# --- pure-Python schoolbook and Karatsuba ------------------------------------
pruns = [rows(p) for p in sorted(glob.glob(os.path.join(here, "raw/py_karatsuba_run*.csv")))]
pruns = [r for r in pruns if r]


def collect(exp):
    out = {}
    for run in pruns:
        for r in run:
            if r["experiment"] == exp:
                out.setdefault((int(r["n"]), int(r["cutoff"])), []).append(float(r["seconds"]))
    return out


size = collect("size")
cut = collect("cutoff")
table = []
for n in sorted({n for n, _ in size}):
    school = size[(n, n)]
    k1 = size[(n, 1)]
    k32 = size[(n, 32)]
    table.append({
        "n": n,
        "school": st.median(school),
        "karatsuba_cutoff_1": st.median(k1),
        "karatsuba_cutoff_32": st.median(k32),
        "school_over_k1": [round(min(s / k for s, k in zip(school, k1)), 3), round(max(s / k for s, k in zip(school, k1)), 3)],
    })
exps = {}
for key in ("school", "karatsuba_cutoff_1", "karatsuba_cutoff_32"):
    pts = [(t["n"], t[key]) for t in table if t["n"] >= 256]
    exps[key] = round(fit([p[0] for p in pts], [p[1] for p in pts]), 3)
cutoffs = [{"n": n, "cutoff": c, "median": st.median(v), "min": min(v), "max": max(v)} for (n, c), v in sorted(cut.items())]
best = min(cutoffs, key=lambda r: r["median"])
summary["pure_python"] = {
    "runs": len(pruns),
    "sizes": table,
    "exponents_n256_to_2048": exps,
    "cutoffs": cutoffs,
    "best_cutoff": best["cutoff"],
    "speedup_best_over_school": round(cutoffs[-1]["median"] / best["median"], 2),
    "speedup_best_over_cutoff_1": round(cutoffs[0]["median"] / best["median"], 2),
}

with open(os.path.join(here, "summary.json"), "w") as f:
    json.dump(summary, f, indent=1)

print("CPython runs:", len(runs))
for name, v in fits.items():
    print(f"  {name:10s} digits {v['digits']}: exponent {v['exponent_median']} (runs {v['exponent_min']}..{v['exponent_max']}, {v['points']} sizes; fit of medians {v['exponent_of_medians']})")
print("  slope per octave (median times):")
for o in octave:
    print(f"    {o['digits_from']:6d} -> {o['digits_to']:6d} digits: {o['slope']}")
print("pure-Python runs:", len(pruns))
for t in table:
    print(f"  n={t['n']:5d} school {t['school']:.3e}  k(c=1) {t['karatsuba_cutoff_1']:.3e}  k(c=32) {t['karatsuba_cutoff_32']:.3e}  school/k1 {t['school_over_k1']}")
print("  exponents over n = 256..2048:", exps)
for c in cutoffs:
    print(f"  cutoff {c['cutoff']:5d} at n={c['n']}: {c['median']:.4f} s ({c['min']:.4f}..{c['max']:.4f})")
print("  best cutoff", best["cutoff"], "speedup over schoolbook", summary["pure_python"]["speedup_best_over_school"], "over cutoff 1", summary["pure_python"]["speedup_best_over_cutoff_1"])
