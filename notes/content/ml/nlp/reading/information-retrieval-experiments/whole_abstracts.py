"""Does the encoder lose because it reads only 256 word pieces?

  python whole_abstracts.py DATA_DIR MODEL_DIR

Cuts every abstract into stretches of up to 254 word pieces, each starting 50 pieces before the
last one ended, gives each its own vector (the title goes in front of every stretch after the
first) and scores an abstract by its best stretch. Needs emb.npz and leaves stretches.npz.
"""
import os
import sys

import numpy as np
from tokenizers import Tokenizer

sys.path.insert(0, ".")
from ir_bench import BM25, MiniLM, analyze, bootstrap, load, ndcg10, rank, recall_at, rrf  # noqa: E402

data, model = sys.argv[1:]
docs, titles, queries, qrels = load(data)
bm = BM25(docs)
qids = sorted(qrels)

tok = Tokenizer.from_file(f"{model}/tokenizer.json")
tok.no_truncation()
tok.no_padding()


def rest(doc):
    """The stretches after the first, whose vector emb.npz already holds."""
    text, title = docs[doc], titles[doc]
    enc = tok.encode(text)
    spans = [o for o, special in zip(enc.offsets, enc.special_tokens_mask) if not special]
    if len(spans) <= 254:
        return []
    room = max(100, 254 - len(tok.encode(title).ids))
    out, start = [], 254 - 50
    while start + 50 < len(spans):
        out.append(title + " " + text[spans[start][0] : spans[min(start + room, len(spans)) - 1][1]])
        start += room - 50
    return out


enc = MiniLM(model)
texts, owner = [], []
for i, d in enumerate(bm.ids):
    for t in rest(d):
        texts.append(t)
        owner.append(i)
print(len(docs), "abstracts,", len(set(owner)), "longer than one stretch,", len(texts), "stretches more")
if os.path.exists("stretches.npz"):
    V = np.load("stretches.npz")["V"]
else:
    V = enc.encode(texts)
    np.savez("stretches.npz", V=V)
Q = enc.encode([queries[q] for q in qids], bs=1)
first = Q @ np.load("emb.npz")["D"].T
all_ = Q @ V.T
best = first.copy()
np.maximum.at(best.T, np.array(owner), all_.T)

words = {q: rank(bm.ids, bm.scores(queries[q])) for q in qids}
runs = {"words": words}
for name, S in [("first 256 pieces", first), ("best stretch", best)]:
    runs[name] = {q: rank(bm.ids, S[i]) for i, q in enumerate(qids)}
    runs[name + " + words"] = {q: rrf([words[q], runs[name][q]]) for q in qids}
v = {}
for name, run in runs.items():
    v[name] = np.array([ndcg10(run[q], qrels[q]) for q in qids])
    r = np.mean([recall_at(run[q], qrels[q], 100) for q in qids])
    print(f"{name:26s} nDCG@10 {v[name].mean():.3f}  recall@100 {r:.3f}")
for a, b in [("best stretch", "first 256 pieces"), ("best stretch", "words"), ("best stretch + words", "best stretch"),
             ("best stretch + words", "words"), ("first 256 pieces + words", "words")]:
    print("%s minus %s: %.3f (%.3f to %.3f)" % (a, b, *bootstrap(v[a], v[b])))

print("claims with one right abstract, top ten by words and not by vectors")
for name in ("first 256 pieces", "best stretch"):
    group = {"words only": 0, "vectors only": 0, "both": 0, "neither": 0}
    for q in qids:
        if len(qrels[q]) == 1:
            d = next(iter(qrels[q]))
            w, x = d in words[q][:10], d in runs[name][q][:10]
            group["both" if w and x else "words only" if w else "vectors only" if x else "neither"] += 1
    print(" ", name, group)
for q in ("660", "1191", "1278", "198", "48", "535", "1088", "785"):
    d = next(iter(qrels[q]))
    i = qids.index(q)
    print(q, "words", words[q].index(d) + 1 if d in words[q] else None,
          *(f"{n} {int((S[i] > S[i][bm.ids.index(d)]).sum()) + 1}" for n, S in [("first", first), ("best", best)]))
