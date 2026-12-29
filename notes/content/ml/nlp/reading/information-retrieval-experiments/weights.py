"""How much a repeated word should count: four rules on the same index and the same 300 claims.

  python weights.py DATA_DIR

The first three ignore length; BM25 (k1 = 0.9, b = 0.4) doesn't, so its b = 0 row is there too.
"""
import math
import sys

import numpy as np

sys.path.insert(0, ".")
from ir_bench import BM25, analyze, load, ndcg10, rank  # noqa: E402

docs, titles, queries, qrels = load(sys.argv[1])
bm = BM25(docs)


def summed(weight):
    def scores(query):
        s = np.zeros(bm.N)
        for t in analyze(query):
            for i, tf in bm.postings.get(t, ()):
                s[i] += weight(tf) * math.log10(bm.N / len(bm.postings[t]))
        return s
    return scores


RULES = {
    "every mention in full": summed(lambda tf: tf),
    "once, however often": summed(lambda tf: 1),
    "1 + log10(count)": summed(lambda tf: 1 + math.log10(tf)),
    "BM25, b = 0": lambda q: bm.scores(q, 0.9, 0),
    "BM25, b = 0.4": bm.scores,
}
for name, scores in RULES.items():
    v = [ndcg10(rank(bm.ids, scores(queries[q]), 10), rel) for q, rel in qrels.items()]
    print(f"{name:24s} nDCG@10 {np.mean(v):.3f}")
    s = scores(queries["1088"])
    for i in np.argsort(-s, kind="stable")[:2]:
        tf = {t: n for t in analyze(queries["1088"]) for j, n in bm.postings[t] if j == i}
        print(f"   {s[i]:6.2f}  {titles[bm.ids[i]][:70]}  {tf}")
