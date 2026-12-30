"""Checks behind three sentences of the note.

  python what_counts.py DATA_DIR MODEL_DIR

Run ir_bench.py first: it leaves dense_scores.npy.
1. How many cited abstracts really decide their claim, and the scores with and without them.
2. Whether names made of letters and digits (ALDH1, p53) favour words over vectors.
3. What joining such names in the index (BCL-2 and Bcl2 both become bcl2) does for the word search.
"""
import json
import re
import sys

import numpy as np
from tokenizers import Tokenizer

sys.path.insert(0, ".")
import ir_bench  # noqa: E402
from ir_bench import BM25, bootstrap, load, ndcg10, rank  # noqa: E402

data, model = sys.argv[1:]
docs, titles, queries, qrels = load(data)
qids = sorted(qrels)
bm = BM25(docs)
S = np.load("dense_scores.npy")  # a row for each of qids
words = {q: rank(bm.ids, bm.scores(queries[q])) for q in qids}
vectors = {q: rank(bm.ids, S[i]) for i, q in enumerate(qids)}
w = np.array([ndcg10(words[q], qrels[q]) for q in qids])
v = np.array([ndcg10(vectors[q], qrels[q]) for q in qids])

claims = {str(c["id"]): c for c in map(json.loads, open(f"{data}/claims_dev.jsonl"))}
decided = np.array([bool(claims[q]["evidence"]) for q in qids])
pairs = sum(len(qrels[q]) for q in qids)
print(f"{decided.sum()} of {len(qids)} claims have a cited abstract that supports or refutes them;",
      f"{sum(len(set(claims[q]['evidence']) & qrels[q]) for q in qids)} of {pairs} pairs")
for name, m in [("with evidence", decided), ("without", ~decided)]:
    print(f"  {name:14s}{m.sum():4d}  words {w[m].mean():.3f}  vectors {v[m].mean():.3f}")
for q in ("1088", "1100", "1", "1278", "660", "1191", "48", "198", "535"):
    print(" ", q, "evidence" if claims[q]["evidence"] else "no evidence", queries[q])

name = re.compile(r"\b[A-Za-z]+-?\d\w*")
named = np.array([bool(name.search(queries[q])) for q in qids])
print("names, for instance:", [name.search(queries[q])[0] for q, n in zip(qids, named) if n][::8])
for label, m in [("letter-and-digit name", named), ("no such name", ~named)]:
    print("%s: %d claims, words minus vectors %.3f (%.3f to %.3f)" % (label, m.sum(), *bootstrap(w[m], v[m])))

plain = ir_bench.analyze
ir_bench.analyze = lambda text, *a: plain(re.sub(r"\b([A-Za-z]+)-(\d+)\b", r"\1\2", text), *a)
joined = BM25(docs)
j = {q: rank(joined.ids, joined.scores(queries[q])) for q in qids}
x = np.array([ndcg10(j[q], qrels[q]) for q in qids])
print("names joined: nDCG@10 %.3f against %.3f, difference %.3f (%.3f to %.3f)" % (x.mean(), w.mean(), *bootstrap(x, w)))
right = next(iter(qrels["1088"]))
print("  claim 1088:", rank(joined.ids, joined.scores(queries["1088"]), joined.N).index(right) + 1)
ir_bench.analyze = plain

# claim 660: the name stands in the first 256 pieces, so later stretches can only help other abstracts
right = next(iter(qrels["660"]))
tok = Tokenizer.from_file(f"{model}/tokenizer.json")
tok.no_truncation()
tok.no_padding()
upto = docs[right].index("onchocerciasis")
print("claim 660: abstract of", len(tok.encode(docs[right]).ids), "word pieces, the name after", len(tok.encode(docs[right][:upto]).ids) - 2)
