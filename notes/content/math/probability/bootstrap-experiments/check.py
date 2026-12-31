"""Numbers of the bootstrap note, and the histograms of its figure.

    python3 check.py > check.txt      (NumPy; about two minutes)

The scores per claim and the etcd latencies were recorded for other notes and are read from their folders.
Writes figure.json.
"""
import json
import math
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
STUDENT = {3: 4.303, 5: 2.776, 10: 2.262, 20: 2.093, 30: 2.045, 100: 1.984, 300: 1.968}  # 97.5th percentile, n - 1 degrees


def resampled(x, of, times=10_000, seed=0):
    rng = np.random.default_rng(seed)
    return of(x[rng.integers(0, len(x), (times, len(x)))])


def middle(values):
    return np.percentile(values, [2.5, 97.5])


def mean(a):
    return a.mean(1)


def binomial(n, p, k):
    return math.comb(n, k) * p**k * (1 - p) ** (n - k)


print("== 300 claims, nDCG@10")
found = json.loads((ROOT / "ml/nlp/reading/information-retrieval-experiments/results.json").read_text())
words = np.array([q["bm25_ndcg10"] for q in found["per_query"]])
vectors = np.array([q["dense_ndcg10"] for q in found["per_query"]])
n = len(words)
for name, x in (("words", words), ("vectors", vectors), ("words - vectors, paired", words - vectors)):
    m = resampled(x, mean)
    lo, hi = middle(m)
    print(f"{name:24} mean {x.mean():.3f}  s/sqrt(n) {x.std(ddof=1) / n**0.5:.4f}  sd of resampled means {m.std():.4f}  95% {lo:.3f} to {hi:.3f}")
apart = resampled(words, mean, seed=1) - resampled(vectors, mean, seed=2)
print(f"resampled separately: sd {apart.std():.4f}, 95% {middle(apart)[0]:.3f} to {middle(apart)[1]:.3f}")
print(f"correlation of the two scores {np.corrcoef(words, vectors)[0, 1]:.2f}, variances {apart.var() / resampled(words - vectors, mean).var():.1f} to 1")
print("fusion, recorded:", [round(v, 3) for v in found["metrics"]["hybrid_rrf"]["ndcg10"]], "minus words, paired:", [round(v, 3) for v in found["paired_vs_bm25"]["hybrid_rrf"]["ndcg10"]])
rng = np.random.default_rng(0)
d = words - vectors
flips = np.concatenate([(rng.choice([-1, 1], (1000, n)) * d).mean(1) for _ in range(1000)])
print(f"a million random sign patterns: {100 * (abs(flips) >= abs(d.mean()) - 1e-12).mean():.1f}% at least as far from 0")
print(f"23 to 15 among 38, two-sided: {2 * sum(binomial(38, 0.5, k) for k in range(16)):.2f}")

print("\n== what a resample contains")
for m in (3, 5, 10, 300):
    print(f"n {m}: a given point is in {100 * (1 - (1 - 1 / m) ** m):.1f}% of resamples, {math.comb(2 * m - 1, m) if m < 20 else 'many'} different resamples")
print("Poisson(1), 0 1 2 3+:", [round(100 * v) for v in (math.exp(-1), math.exp(-1), math.exp(-1) / 2, 1 - 2.5 * math.exp(-1))])
density = math.exp(-(1.96**2) / 2) / math.sqrt(2 * math.pi)
for times in (300, 1_000, 10_000):
    print(f"{times} resamples: an end is off by {math.sqrt(0.025 * 0.975 / times) / density:.3f} standard errors")

print("\n== etcd writes, three clusters, no delay added, ms")
runs = json.loads((ROOT / "systems/distributed-systems/consensus-and-commit/managing-critical-state-experiments/results.json").read_text())["runs"]
puts = [np.array(r["put"]) / 1000 for r in runs if r["exp"] == "sym3" and r["delays"] == [0, 0, 0]]
assert [len(p) for p in puts] == [300] * 3
STATS = {
    "median": lambda a: np.median(a, 1),
    "mean": mean,
    "p99": lambda a: np.percentile(a, 99, axis=1),
    "max": lambda a: a.max(1),
}
BINS = 60
figure = {}
for name, of in STATS.items():
    draws = [resampled(p, of) for p in puts]
    low, high = min(v.min() for v in draws), max(v.max() for v in draws)
    pad = 0.03 * (high - low)
    low, high = low - pad, high + pad
    rows = []
    for p, v in zip(puts, draws):
        a, b = middle(v)
        value = float(of(p[None])[0])
        rows.append({"value": round(value, 4), "low": round(float(a), 4), "high": round(float(b), 4), "bins": np.histogram(v, BINS, (low, high))[0].tolist()})
        print(f"{name:6} {value:.3f}  95% {a:.3f} to {b:.3f}")
    figure[name] = {"from": round(float(low), 4), "to": round(float(high), 4), "rows": rows}
(HERE / "figure.json").write_text(json.dumps(figure, separators=(",", ":")) + "\n")
medians = np.array([np.median(p) for p in puts])
half = STUDENT[3] * medians.std(ddof=1) / 3**0.5
print(f"t interval from the three medians: {medians.mean():.2f} +- {half:.2f}, {medians.mean() - half:.2f} to {medians.mean() + half:.2f}")
print(f"resampling the three medians: {middle(resampled(medians, mean))}, a resample is three times the lowest with probability {1 / 27:.3f}")
print(f"all 900 writes as one sample: {middle(resampled(np.concatenate(puts), STATS['median']))}")
largest = resampled(puts[0], STATS["max"])
print(f"first cluster: the largest write is the largest in {100 * (largest == puts[0].max()).mean():.1f}% of resamples; the five largest {np.sort(puts[0])[-5:]}")
# Median from order statistics: the number of draws below it is binomial(300, 1/2).
below = np.cumsum([binomial(300, 0.5, k) for k in range(301)])
r = max(k for k in range(301) if below[k - 1] <= 0.025)  # x_(r) is above the median if fewer than r draws are below it
print(f"median between the {r}th and {301 - r}th of 300 values with probability {100 * (1 - 2 * below[r - 1]):.1f}%: {np.sort(puts[0])[r - 1]:.3f} to {np.sort(puts[0])[300 - r]:.3f}")

print("\n== coverage of 95% intervals for a mean, 20,000 samples each, 1,000 resamples")
rng = np.random.default_rng(1)
SETS, TIMES = 20_000, 1_000


def coverage(name, draw, true, n):
    miss = {k: [0, 0] for k in ("percentile", "basic", "t", "bootstrap t")}
    chunk = max(1, 20_000_000 // (TIMES * n))
    done = 0
    while done < SETS:
        k = min(chunk, SETS - done)
        x = draw((k, n))
        again = x[np.arange(k)[:, None, None], rng.integers(0, n, (k, TIMES, n))]
        m, s = again.mean(2), again.std(2, ddof=1)
        middle_, error = x.mean(1), x.std(1, ddof=1) / n**0.5
        lo, hi = np.percentile(m, [2.5, 97.5], axis=1)
        gap = m - middle_[:, None]
        t = np.where(s > 1e-12, gap / np.where(s > 1e-12, s, 1) * n**0.5, np.sign(gap) * 1e9)
        tl, th = np.percentile(t, [2.5, 97.5], axis=1)
        ends = {"percentile": (lo, hi), "basic": (2 * middle_ - hi, 2 * middle_ - lo), "t": (middle_ - STUDENT[n] * error, middle_ + STUDENT[n] * error), "bootstrap t": (middle_ - th * error, middle_ - tl * error)}
        for key, (a, b) in ends.items():
            miss[key][0] += int((b < true).sum())
            miss[key][1] += int((a > true).sum())
        done += k
    print(f"{name:11} n {n:3}  " + "  ".join(f"{k} {100 - 100 * (a + b) / SETS:.1f} (below {100 * a / SETS:.1f}, above {100 * b / SETS:.1f})" for k, (a, b) in miss.items()), flush=True)


for size in (5, 10, 30, 100):
    coverage("normal", rng.standard_normal, 0, size)
for size in (5, 10, 30, 100):
    coverage("exponential", lambda s: rng.exponential(1, s), 1, size)
coverage("Pareto 1.5", lambda s: 1 + rng.pareto(1.5, s), 3, 100)
