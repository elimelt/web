"""Where words, vectors and their fusion put the right abstract, claim by claim.

  python which_search.py DATA_DIR MODEL_DIR [FIGURE_DIR]

Run ir_bench.py first: it leaves the abstracts' vectors in emb.npz. Uses BM25 at k1 = 0.9, b = 0.4,
the encoder at 256 word pieces, and reciprocal rank fusion over the first 1,000 of each list. With
FIGURE_DIR it writes which-search/claims.json, the claims of the figure.
"""
import json
import sys

import numpy as np

sys.path.insert(0, ".")
from ir_bench import BM25, MiniLM, analyze, load, rank, rrf  # noqa: E402

FIGURE = ["1278", "660", "1191", "48", "198", "535"]

data, model, *figures = sys.argv[1:]
docs, titles, queries, qrels = load(data)
bm = BM25(docs)
D = np.load("emb.npz")["D"]
qids = sorted(qrels)
S = MiniLM(model).encode([queries[q] for q in qids], bs=1) @ D.T

rows = {}
for i, q in enumerate(qids):
    if len(qrels[q]) > 1:
        continue
    right = next(iter(qrels[q]))
    w = rank(bm.ids, bm.scores(queries[q]), bm.N)
    v = rank(bm.ids, S[i], bm.N)
    f = rrf([w[:1000], v[:1000]])
    shared = [t for t in dict.fromkeys(analyze(queries[q])) if t in set(analyze(docs[right]))]
    rows[q] = {"claim": queries[q], "title": titles[right], "words": w.index(right) + 1, "vectors": v.index(right) + 1,
               "both": f.index(right) + 1 if right in f else None, "shared": shared, "terms": len(set(analyze(queries[q])))}

n = len(rows)
top10 = lambda r, k: r[k] is not None and r[k] <= 10  # noqa: E731
print(n, "claims with one right abstract. In the top ten:")
for name, w, v in [("both lists", 1, 1), ("words only", 1, 0), ("vectors only", 0, 1), ("neither", 0, 0)]:
    group = [r for r in rows.values() if top10(r, "words") == w and top10(r, "vectors") == v]
    print(f"  {name:13s}{len(group):4d}   of these the fused list has {sum(top10(r, 'both') for r in group)}")
print("  fused list:", sum(top10(r, "both") for r in rows.values()))
for title, key, other in [("vectors far ahead", "vectors", "words"), ("words far ahead", "words", "vectors")]:
    print(title)
    for q, r in sorted(rows.items(), key=lambda x: -x[1][other])[:400]:
        if r[key] <= 5 and r[other] > 12:
            print(f"  {q:5s}{r['words']:6d}{r['vectors']:6d}{r['both'] or 0:6d}  {len(r['shared'])}/{r['terms']} {r['claim']} | {r['title'][:110]}")
# of the abstracts in the first ten by words, how many are in the first ten by vectors too?
kept = {True: [0, 0], False: [0, 0]}
hits = []
for i, q in enumerate(qids):
    w = rank(bm.ids, bm.scores(queries[q]), bm.N)
    v = rank(bm.ids, S[i], bm.N)
    for d in w[:10]:
        kept[d in qrels[q]][0] += d in v[:10]
        kept[d in qrels[q]][1] += 1
    terms = set(analyze(queries[q]))
    for d in qrels[q]:
        hits.append((len(terms & set(analyze(docs[d]))) / len(terms), d in w[:10], d in v[:10]))
print("in the first ten by words, also in it by vectors: right %d of %d, wrong %d of %d" % (*kept[True], *kept[False]))
for name, lo, hi in [("under half", 0, 0.5), ("half to 80%", 0.5, 0.8), ("80% or more", 0.8, 2)]:
    b = [(w, v) for c, w, v in hits if lo <= c < hi]
    print(f"  {name:12s}{len(b):4d} pairs, words {np.mean([w for w, _ in b]):.0%}, vectors {np.mean([v for _, v in b]):.0%},"
          f" only words {sum(w and not v for w, v in b)}, only vectors {sum(v and not w for w, v in b)}")

# claim 660: is it the rest of the abstract that hides the word from the vector?
q, i = "660", qids.index("660")
right = next(iter(qrels[q]))
corpus = {str(d["doc_id"]): d["abstract"] for d in map(json.loads, open(f"{data}/corpus.jsonl"))}
naming = [x for x in corpus[right] if "onchocerciasis" in x]
enc = MiniLM(model)
claim = enc.encode([queries[q]])[0]
for name, text in [("whole", docs[right]), ("title", titles[right])] + [("sentence", x) for x in naming]:
    c = float(enc.encode([text])[0] @ claim)
    others = np.delete(S[i], bm.ids.index(right))
    print(f"  claim 660, {name}: cosine {c:.3f}, would rank {int((others > c).sum()) + 1}  {text[:200]!r}")
print("in the figure")
for q in FIGURE:
    print(" ", q, rows[q])
if figures:
    json.dump([rows[q] for q in FIGURE], open(f"{figures[0]}/which-search/claims.json", "w"), indent=1, ensure_ascii=False)
