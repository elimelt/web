"""The sections of this site as word vectors, and what a random projection does to them.

Run: python3 sections.py > sections.txt   (about a minute, 1 GB of memory)
Writes ../../../../src/figures/math/probability/high-dimensional-vectors/shorter-vectors/data.json for the figure.

The text is that of commit 1d2792e of github.com/elimelt/web, 30 December 2026. A section is what stands
before the first "## " heading of a note, or between two of them (lower headings stay inside), if it has at least 50 words once code,
formulas, tags and addresses are taken out. A word is a run of two or more letters. A section's vector has one coordinate for each
word: (1 + ln count) * ln(sections / sections with the word), then the vector is scaled to length 1.
"""

import collections
import io
import json
import math
import re
import subprocess
import tarfile
from pathlib import Path

import numpy as np

from project import numbers_needed, project

COMMIT = "1d2792e"
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / "src/figures/math/probability/high-dimensional-vectors/shorter-vectors/data.json"


def sections():
    tar = subprocess.run(["git", "-C", str(ROOT.parent), "archive", COMMIT, "notes/content"], capture_output=True, check=True).stdout
    files = tarfile.open(fileobj=io.BytesIO(tar))
    names, words, notes = [], [], 0
    for m in sorted((m for m in files if re.search(r"\.mdx?$", m.name)), key=lambda m: m.name):
        text = files.extractfile(m).read().decode("utf8")
        front = re.match(r"---\n(.*?)\n---\n", text, re.S)
        if not front:
            continue
        notes += 1
        title = re.search(r"^title:\s*(.*)$", front[1], re.M)[1].strip("\"' ")
        body = re.sub(r"```.*?```", " ", text[front.end():], flags=re.S)
        parts = re.split(r"^##\s+(.*)$", body, flags=re.M)
        for heading, part in [("", parts[0]), *zip(parts[1::2], parts[2::2])]:
            part = re.sub(r"\$\$.*?\$\$|\$[^$\n]*\$", " ", part, flags=re.S)
            part = re.sub(r"https?://\S+|<[^>]+>|\]\([^)]*\)|\[\[[^|\]]*\|", " ", part)
            found = re.findall(r"[a-z]{2,}", part.lower())
            if len(found) >= 50:
                names.append((title, re.sub(r"[`*$]", "", heading).strip()))
                words.append(collections.Counter(found))
    return notes, names, words


def vectors(words):
    n = len(words)
    used = collections.Counter(w for c in words for w in c)
    column = {w: j for j, w in enumerate(sorted(used))}
    x = np.zeros((n, len(column)), np.float32)
    for i, c in enumerate(words):
        for w, times in c.items():
            x[i, column[w]] = (1 + math.log(times)) * math.log(n / used[w])
    return x


def unit(x):
    return x / np.linalg.norm(x, axis=1)[:, None]


def distances(x):
    x = x.astype(np.float64)
    sq = (x * x).sum(1)
    d = sq[:, None] + sq[None] - 2 * (x @ x.T)
    d = np.sqrt(np.maximum(d, 0))
    np.fill_diagonal(d, 0)
    return d


notes, names, words = sections()
raw = vectors(words)
x = unit(raw)
n, d = x.shape
pairs = np.triu_indices(n, 1)
true = distances(x)
print(f"{notes} notes, {n:,} sections, {d:,} different words, {len(pairs[0]):,} pairs")
print(f"a section uses {np.mean((x > 0).sum(1)):.0f} different words on average")
t = true[pairs]
print(f"angle of a typical pair (median): {math.degrees(math.acos(1 - np.median(t)**2 / 2)):.1f} degrees; "
      f"closest pair at distance {t.min():.3f}")


# ---- nearest, typical and farthest -------------------------------------------------------------

def contrast(name, dist):
    far = dist.max(1)
    near = np.where(np.eye(n, dtype=bool), np.inf, dist).min(1)
    typical = np.median(dist, axis=1)
    print(f"{name:42} nearest {np.median(near / typical):.3f}  farthest {np.median(far / typical):.3f} of the typical distance")
    return near


print("\n== For the median point: nearest and farthest of the others, as a share of the median distance")
rng = np.random.default_rng(1)
for dim in (2, 10, 100, 768, d):
    contrast(f"{n} normal vectors, {dim} dimensions", distances(rng.standard_normal((n, dim), dtype=np.float32)))
near = contrast(f"sections, {d} words", true)
mixed = raw.copy()
for j in range(d):
    mixed[:, j] = raw[rng.permutation(n), j]
mixed_near = contrast("sections, each word's column shuffled", distances(unit(mixed)))


def deal(weights, rounds, rng):
    """The words dealt out again: every word keeps all its weights and every section its number of different words.
    A step takes two entries (section a, word v) and (section b, word w) and exchanges the sections,
    unless a already has w or b already has v."""
    row, col = np.nonzero(weights)
    value = weights[row, col]
    taken = weights > 0
    for _ in range(rounds):
        # Pairs of entries, in slices small enough that few of them touch the same place.
        for part in np.array_split(rng.permutation(len(row))[: len(row) // 2 * 2].reshape(-1, 2), 200):
            e, f = part.T
            ok = ~taken[row[e], col[f]] & ~taken[row[f], col[e]]
            e, f = e[ok], f[ok]
            new = np.concatenate([row[e] * weights.shape[1] + col[f], row[f] * weights.shape[1] + col[e]])
            _, back, times = np.unique(new, return_inverse=True, return_counts=True)
            ok = (times[back] == 1).reshape(2, -1).all(0)
            e, f = e[ok], f[ok]
            taken[row[e], col[e]] = taken[row[f], col[f]] = False
            row[e], row[f] = row[f], row[e]
            taken[row[e], col[e]] = taken[row[f], col[f]] = True
    out = np.zeros_like(weights)
    out[row, col] = value
    return out


dealt = deal(raw, 30, np.random.default_rng(2))
assert ((dealt > 0).sum(1) == (raw > 0).sum(1)).all() and (np.sort(dealt, 0) == np.sort(raw, 0)).all()
print(f"entries still in place after dealing: {np.mean((dealt > 0)[raw > 0]):.3f}")
dealt_dist = distances(unit(dealt))
dealt_near = contrast("sections, words dealt out again", dealt_dist)
angle = lambda dist: math.degrees(math.acos(1 - np.median(dist) ** 2 / 2))
print(f"angle to the nearest section: median {angle(near):.1f} degrees, with words dealt out again {angle(dealt_near):.1f}, with columns shuffled {angle(mixed_near):.1f}")
print(f"typical pair after dealing: {angle(dealt_dist[pairs]):.1f} degrees")
plane = rng.standard_normal((n, 2))
turn = np.linalg.qr(rng.standard_normal((768, 2)))[0]
print(f"a plane turned into 768 dimensions changes no distance by more than {np.abs(distances(plane) - distances(plane @ turn.T)).max():.1e}")


# ---- shorter vectors ---------------------------------------------------------------------------

first = np.where(np.eye(n, dtype=bool), np.inf, true).argmin(1)


def judge(name, dist, k=None):
    ratio = dist[pairs] / t
    masked = np.where(np.eye(n, dtype=bool), np.inf, dist)
    ahead = (masked < masked[np.arange(n), first][:, None]).sum(1)
    print(f"{name:22} ratio after/before: sd {ratio.std():.4f}{f' (rule {1 / math.sqrt(2 * k):.4f})' if k else ''}"
          f"  smallest {ratio.min():.3f} largest {ratio.max():.3f};"
          f"  nearest still nearest {np.mean(ahead == 0):.3f}, in first 10 {np.mean(ahead < 10):.3f}, in first 50 {np.mean(ahead < 50):.3f}")
    return ratio


def promised(k, risk=0.05):
    lo, hi = 0.0, 1.5
    while hi - lo > 1e-9:
        e = (lo + hi) / 2
        lo, hi = (e, hi) if math.log(n * n / risk) > k * (e * e - e**3 / 3) else (lo, e)
    return hi


KS = [10, 20, 50, 100, 200, 500, 1000, 2000]
print("\n== All pairs, distance after / distance before, one matrix of 2,000 columns, first k of them")
rng = np.random.default_rng(12)
matrix = rng.standard_normal((d, KS[-1]))
long = x.astype(np.float64) @ matrix
short = {k: distances(long[:, :k] / math.sqrt(k)) for k in KS}
for k in KS:
    ratio = judge(f"k={k}", short[k], k)
    print(f"{'':22} promised for all pairs with probability 0.95: within {promised(k):.3f};  worst here {np.abs(ratio - 1).max():.3f}")

print("\n== Why the nearest changes")
row = np.arange(n)
ordered = np.sort(np.where(np.eye(n, dtype=bool), np.inf, true), axis=1)
print("median over sections, farther than the nearest by: " + ", ".join(
    f"{name} {np.median(ordered[:, j - 1] / ordered[:, 0]) - 1:.3f}" for name, j in (("2nd", 2), ("5th", 5), ("10th", 10), ("50th", 50))))
place_before = np.where(np.eye(n, dtype=bool), np.inf, true).argsort(1, kind="stable").argsort(1) + 1
for k in KS[2:]:
    masked = np.where(np.eye(n, dtype=bool), np.inf, short[k])
    place = (masked < masked[row, first][:, None]).sum(1) + 1
    lost = place > 1
    was = place_before[row, masked.argmin(1)][lost]
    print(f"k={k:5}  place of the old nearest: median {np.median(place):.0f}, 5% beyond {np.quantile(place, 0.95):.0f};"
          f"  where it lost, the new nearest was before in the first 5: {np.mean(was <= 5):.2f}, first 10: {np.mean(was <= 10):.2f},"
          f" beyond 500: {np.mean(was > 500):.2f}, median place {np.median(was):.0f}")

print("\n== Cosines after the projection, and the shift that all distances of a section share")
before = 1 - true[pairs] ** 2 / 2
print(f"cosine of a typical pair (median) {np.median(before):.3f}")
for k in (50, 200, 1000):
    y = unit(long[:, :k])
    after = (y @ y.T)[pairs]
    lengths = np.linalg.norm(long[:, :k], axis=1) / math.sqrt(k)
    middle = np.array([np.median(np.delete(short[k][i], i)) for i in range(n)])
    print(f"k={k:5}  sd of the error of the cosine {np.std(after - before):.4f}, 1/sqrt(k) = {1 / math.sqrt(k):.4f};"
          f"  correlation of a section's own length after with its median distance after: {np.corrcoef(lengths, middle)[0, 1]:.3f}")

k = numbers_needed(n, 0.1, 0.05)
worst = [np.abs(distances(project(x.astype(np.float64), k, np.random.default_rng(100 + s)))[pairs] / t - 1).max() for s in range(10)]
print(f"\nk={k} promises 10% for all pairs. Worst pair in ten draws of the matrix: " + " ".join(f"{w:.3f}" for w in worst))

print("\n== Other ways to get k numbers")
u, s, vt = np.linalg.svd(x.astype(np.float64), full_matrices=False)
for k in (50, 200, 1000):
    judge(f"SVD, k={k}", distances(u[:, :k] * s[:k]))
    judge(f"random signs, k={k}", distances(x.astype(np.float64) @ (rng.integers(0, 2, (d, k)) * 2.0 - 1) / math.sqrt(k)), k)

# ---- the figure ----------------------------------------------------------------------------------

print("\n== The five sections in the figure")
CHOSEN = [
    ("Transmission Control Protocol (TCP)", "Each ACK lets more go"),
    ("Virtual Memory and Paging", "The page table is a tree"),
    ("What a Llama-style model computes and what it costs", "KV cache"),
    ("Raft", "Three copies of an old entry"),
    ("Electronic Components", "A transistor as a switch"),
]
SHOWN = KS[2:]
LOW, BIN, BINS = 0.8, 0.02, 55


def histogram(row, i):
    others = np.delete(row, i)
    assert LOW <= others.min() and others.max() < LOW + BIN * BINS, (others.min(), others.max())
    counts = np.bincount(((others - LOW) / BIN).astype(int), minlength=BINS)
    assert counts.sum() == n - 1
    return counts.tolist()


def label(i):
    title, heading = names[i]
    return [title, heading]


queries = []
for want in CHOSEN:
    i = names.index(want)
    order = np.argsort(true[i], kind="stable")[1:6]
    queries.append({
        "name": label(i),
        "before": histogram(true[i], i),
        "after": [histogram(short[k][i], i) for k in SHOWN],
        "near": [{
            "name": label(j),
            "before": round(float(true[i, j]), 4),
            "after": [round(float(short[k][i, j]), 4) for k in SHOWN],
            "rank": [int((np.delete(short[k][i], i) < short[k][i, j]).sum()) + 1 for k in SHOWN],
        } for j in order],
    })
    print(" > ".join(names[i]), "| places of its five nearest for k in", SHOWN)
    for near in queries[-1]["near"]:
        print("   ", near["before"], near["rank"], " > ".join(near["name"]))
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps({"sections": n, "words": d, "ks": SHOWN, "low": LOW, "bin": BIN, "queries": queries}, ensure_ascii=False, separators=(",", ":")) + "\n")
