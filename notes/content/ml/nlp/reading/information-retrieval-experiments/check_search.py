"""Runs search.py, the listing in the note, on SciFact and compares it with ir_bench.BM25.

  python check_search.py DATA_DIR

With the same analyzer the two must rank every abstract alike, up to ties. With search.py's own
words() (no stemming, no stop words removed) it must reproduce ir_bench's "nostem" run.
"""
import sys

import numpy as np

sys.path.insert(0, ".")
import search  # noqa: E402
from ir_bench import BM25, analyze, load, ndcg10, rank  # noqa: E402

docs, titles, queries, qrels = load(sys.argv[1])
for name, words, stem in [("plain words", search.words, False), ("stemmed, stop words removed", analyze, True)]:
    index = search.Index(docs, words)
    bench = BM25(docs, stem=stem, stop=stem)
    ours, theirs, worst = [], [], 0.0
    for q, rel in qrels.items():
        for k1, b in [(0.9, 0.4), (0.0, 0.5), (2.0, 1.0)]:
            s = bench.scores(queries[q], k1, b)
            top = index.search(queries[q], k1, b)
            assert len(top) == int((s > 0).sum())
            at = s[[bench.ids.index(d) for d in top[:200]]]
            worst = max(worst, float(np.abs(at - np.sort(s)[::-1][: len(at)]).max()))
        ours.append(ndcg10(index.search(queries[q]), rel))
        theirs.append(ndcg10(rank(bench.ids, bench.scores(queries[q])), rel))
    print(f"{name}: nDCG@10 {np.mean(ours):.4f}, ir_bench {np.mean(theirs):.4f}, largest score difference {worst:.1e}")
    if not stem:
        rel = next(iter(qrels["1088"]))
        print("  claim 1088, plain words:", index.search(queries["1088"]).index(rel) + 1)
        print("  with BCL-2:", index.search(queries["1088"].replace("Bcl2", "BCL-2")).index(rel) + 1)
