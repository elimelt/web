"""Draws 2,000 plain and 2,000 weighted samples of the page-view records at
three sizes, and writes the data of the note's two figures.

  python3 -I runs.py FIGURES_DIR > runs.txt        (about a minute, NumPy)

records.bin.gz holds every record of 1 in 4,096 pages on 4 March 2026
(make_fig.py packs it). An estimate is printed as a share of the truth. "exact"
is the error by the formula n s sqrt((1 - K/n) / K) for a plain sample, which
2,000 samples of such uneven weights only approach.
"""
import gzip, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
names = json.load(open(f"{HERE}/meta.json"))["names"]
raw = np.frombuffer(gzip.decompress(open(f"{HERE}/records.bin.gz", "rb").read()), np.uint8).reshape(-1, 5).astype(int)
project = raw[:, 0] | raw[:, 1] << 8
W = (raw[:, 3] | raw[:, 4] << 8).astype(float)
n = len(W)
subsets = {
    "all": np.ones(n, bool),
    "mobile": project == names.index("en.m"),
    "one": W == 1,
    "galician": project == names.index("gl"),
}
top = np.zeros(n, bool)
top[np.argsort(-W, kind="stable")[:100]] = True
print(f"{n} records, {W.sum():.0f} views, the heaviest {W.max():.0f}; the 100 heaviest hold {W[top].sum() / W.sum():.1%}")
for s, m in subsets.items():
    print(f"  {s}: {m.sum()} records, {W[m].sum():.0f} views, {W[m].sum() / W.sum():.1%} of all")

rng = np.random.default_rng(1)
RUNS, SHOWN = 2000, 200
out = {}
for K in (100, 400, 1000):
    est = {(a, s): np.zeros(RUNS) for a in ("plain", "weighted") for s in subsets}
    held = {s: 0 for s in subsets}
    cut, sure, light, counts, notop = [], [], [], [], 0
    for r in range(RUNS):
        i = np.argpartition(rng.random(n), K)[:K]
        notop += not top[i].any()
        for s, m in subsets.items():
            est["plain", s][r] = n / K * W[i][m[i]].sum()
        ticket = (1 - rng.random(n)) / W
        j = np.argpartition(ticket, K)[: K + 1]
        j = j[np.argsort(ticket[j])]
        c, j = 1 / ticket[j[K]], j[:K]
        cut.append(c)
        sure.append((W >= c).sum())
        light.append((W[j] == 1).sum())
        count = np.maximum(W[j], c)
        var = c * np.maximum(0, c - W[j])
        counts.append((count / W[j]).sum() / n)
        for s, m in subsets.items():
            e = est["weighted", s][r] = count[m[j]].sum()
            held[s] += abs(e - W[m].sum()) <= 2 * np.sqrt(var[m[j]].sum())
    print(f"K = {K}: median 1/t {np.median(cut):.0f}, certain {np.median(sure):.0f}, one-view records in a weighted sample {np.mean(light):.0f}, plain samples without any of the 100 heaviest {notop / RUNS:.0%}")
    print(f"  number of records, from a weighted sample: rms error {np.sqrt(((np.array(counts) - 1) ** 2).mean()):.3f}")
    out[K] = {}
    for s, m in subsets.items():
        for a in ("plain", "weighted"):
            e = est[a, s] / W[m].sum()
            lo, mid, hi = np.percentile(e, [5, 50, 95])
            extra = f", ±2 sd held the truth in {held[s] / RUNS:.0%}" if a == "weighted" else f", exact {n * np.std(W * m, ddof=1) * np.sqrt((1 - K / n) / K) / W[m].sum():.3f}"
            print(f"  {s:8} {a:8} 5% {lo:.2f}  median {mid:.2f}  95% {hi:.2f}  max {e.max():.1f}  below 1: {(e < 1).mean():.0%}  zero: {(e == 0).mean():.0%}  rms error {np.sqrt(((e - 1) ** 2).mean()):.3f}{extra}")
            if s != "galician":
                out[K].setdefault(s, {})[a] = {"low": round(lo, 3), "high": round(hi, 3), "runs": [float(f"{x:.3g}") for x in e[:SHOWN]]}
if len(sys.argv) > 1:
    json.dump(out, open(f"{sys.argv[1]}/sample-runs/runs.json", "w"), separators=(",", ":"))
    w, c = np.unique(W.astype(int), return_counts=True)
    json.dump([[int(a), int(b)] for a, b in zip(w, c)], open(f"{sys.argv[1]}/tickets/weights.json", "w"), separators=(",", ":"))
