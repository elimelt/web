"""Data for the note's figures, and the numbers its text quotes.

Usage: python export_figures.py RATINGS_CSV BOOKS_CSV WORK_DIR FIGURES_DIR
Needs places{0,1,2}.npz, als0.npz from pipeline.py and results/*.json.

The 100 readers of the first figure come from run 0. They are picked so that in
every setting the figure offers, their counts equal the average of all 10,000
readers over three runs, rounded to whole readers.
"""
import csv, json, os, re, sys
import numpy as np
import common, ivf

RATINGS, BOOKS, WORK, FIG = sys.argv[1:5]
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results")
runs = [json.load(open(os.path.join(RES, f"pipeline-{s}.json"))) for s in range(3)]
z = np.load(os.path.join(WORK, "places0.npz"))
ev, held = z["ev"], z["held"]
info = {int(r["book_id"]) - 1: r for r in csv.DictReader(open(BOOKS, encoding="utf-8"))}


def title(i):
    t = " ".join(re.sub(r"\s*\(.*$", "", info[int(i)]["title"]).split())
    return t if len(t) < 40 else re.sub(r": .*$", "", t)


SERIES = re.compile(r"\((.+?),? #")
series = {i: (m[1].split(";")[0].strip() if (m := SERIES.search(r["title"])) else None) for i, r in info.items()}
author = {i: re.sub(r"[^a-z]", "", r["authors"].split(",")[0].lower()) for i, r in info.items()}

a = np.loadtxt(RATINGS, delimiter=",", skiprows=1, dtype=np.int32)
a = a[a[:, 2] >= 4]
a = a[np.argsort(a[:, 0], kind="stable")]
st = np.searchsorted(a[:, 0] - 1, ev)
en = np.searchsorted(a[:, 0] - 1, ev, side="right")
last = [a[s:e - 1, 1][-3:] - 1 for s, e in zip(st, en)]

# ---- 100 readers
sets = [f"{m},{k}" for k in (50, 200, 1000) for m in ("als", "pop", "recent")]
cols, goal = [], []
mean = lambda s, what: 100 * np.mean([r["sets"][s][what] for r in runs])
for s in sets:
    e, t = z[s + "__ease"], z[s + "__trained"]
    cols += [t >= 0, (e >= 0) & (e < 10), (t >= 0) & (t < 10)]
    goal += [mean(s, "recall"), mean(s, "ease"), mean(s, "trained")]
X, goal = np.array(cols).T.astype(int), np.rint(goal).astype(int)
rng = np.random.default_rng(0)
pick = rng.choice(len(ev), 100, replace=False)
loss = 1
while loss:
    # give one slot to whichever reader brings the counts closest, ties at random
    i = rng.integers(100)
    rest = np.delete(pick, i)
    off = np.abs(X[rest].sum(0) + X - goal).sum(1).astype(float)
    off[rest] = np.inf
    pick[i] = rng.choice(np.flatnonzero(off <= off.min() + (rng.random() < 0.1)))
    loss = np.abs(X[pick].sum(0) - goal).sum()
i0 = sets.index("als,200")
# slots: default outcome first, then what the other settings do for the reader
order = sorted(pick, key=lambda j: (X[j, 3 * i0] + X[j, 3 * i0 + 2], X[j, 3 * 5] + X[j, 3 * 5 + 2], X[j].sum(), z["rank_als"][j]))
rows = []
for j in order:
    cut = lambda name: [int(min(z[s + name][j], 999)) for s in sets]
    rows.append({"last": [title(b) for b in last[j]], "next": title(held[j]), "als": int(z["rank_als"][j]) + 1,
                 "recent": int(z["rank_recent"][j]) + 1, "plain": cut("__ease"), "trained": cut("__trained")})
f = int(os.environ.get("FIRST", -1))
if f < 0:
    f = next(n for n, j in enumerate(order) if z["als,200__trained"][j] < 0 and 0 <= z["recent,200__trained"][j] < 3)
rows[f]["first"] = 1
json.dump(rows, open(os.path.join(FIG, "where", "readers.json"), "w"), ensure_ascii=False, separators=(",", ":"))

# ---- quota chart
Q = [0, 10, 25, 50, 100, 150, 200]
name = lambda m, n: {0: "als,200", 50: f"{m},200"}.get(n, f"{m}-q{n}")
q = {"places": Q, **{m: [round(mean(name(m, n), "trained") / 100, 4) for n in Q] for m in ("recent", "pop")}}
json.dump(q, open(os.path.join(FIG, "quota", "quota.json"), "w"))

# ---- the inverted file, eight readers
train, seen, heldout = common.load(RATINGS)
m = np.load(os.path.join(WORK, "als0.npz")); U, V = m["U"], m["V"]
C, lists = ivf.build(V, 100, seed=0)
home = np.empty(len(V), int)
for l, x in enumerate(lists): home[x] = l
P = [1, 2, 4, 8, 16, 32, 64, 100]
quality = json.load(open(os.path.join(RES, "quality.json")))
ivfs = [r for run in quality["runs"] for r in run["ivf"]]
avg = [{"recall": np.mean([r["recall_vs_exact"][str(p)]["100"] for r in ivfs]),
        "kept": np.mean([r["heldout_hit"][str(p)]["100"] for r in ivfs]) / np.mean([r["heldout_hit"]["100"]["100"] for r in ivfs])} for p in P]
good = []
for x in np.random.default_rng(5).permutation(ev):
    S = V @ U[x]; S[seen[x].indices] = -np.inf
    o = np.argsort(-S, kind="stable"); r = np.empty(100, int); r[np.argsort(-(C @ U[x]), kind="stable")] = np.arange(1, 101)
    ok = np.isfinite(S)
    opened = r[home[o[:300]]]; f8 = (opened[:100] <= 8).sum()
    good.append((int(f8), {"opened": opened.tolist(), "scored": [int((ok & (r[home] <= p)).sum()) for p in P],
                 "next": title(heldout[x]), "place": int(np.nonzero(o == heldout[x])[0][0]) + 1, "home": int(r[home[heldout[x]]])}))
    if len(good) == 200: break
f8 = np.array([g[0] for g in good]); print("found at 8 lists, 200 readers: mean", f8.mean(), "deciles", np.percentile(f8, [10, 50, 90]))
want = [62, 45, 80, 30, 55, 92, 70, 50]
used = [min((g for g in good), key=lambda g: abs(g[0] - w))[1] for w in want]
json.dump({"readers": used, "average": [{k: round(float(v), 4) for k, v in a_.items()} for a_ in avg]},
          open(os.path.join(FIG, "lists", "lists.json"), "w"), ensure_ascii=False, separators=(",", ":"))

# ---- numbers in the text
print("\nset, recall / simple ranker / trained ranker, mean and spread over 3 runs")
for s in runs[1]["sets"]:
    print(f"{s:14s}", *[f"{100 * np.mean(v):5.1f} ({100 * np.ptp(v):.1f})" for v in ([r["sets"][s][w] for r in runs] for w in ("recall", "ease", "trained"))])
for w in runs[0]["all"]: print("all 10,000:", w, [round(100 * r["all"][w], 1) for r in runs])
near = np.array([any(author[int(b)] == author[int(h)] or (series[int(h)] and series[int(b)] == series[int(h)]) for b in l) for l, h in zip(last, held)])
ser = np.array([any(series[int(h)] and series[int(b)] == series[int(h)] for b in l) for l, h in zip(last, held)])
shown = lambda p: (p >= 0) & (p < 10)
for r in range(3):
    zr = np.load(os.path.join(WORK, f"places{r}.npz"))
    A, Bk = zr["als,200__trained"], zr["recent,200__trained"]
    gain, lose = shown(Bk) & ~shown(A), shown(A) & ~shown(Bk)
    print(f"run {r}: lost at retrieval, at ranking, nowhere:", (A < 0).sum(), (A >= 10).sum(), shown(A).sum(),
          "| newly shown", gain.mean(), "no longer", lose.mean(),
          "| same series as one of the last three:", ser[gain].mean(), "all readers", ser.mean(), "or author", near[gain].mean())
