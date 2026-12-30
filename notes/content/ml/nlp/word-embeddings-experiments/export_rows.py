"""Rows of the co-occurrence table for the figure, and a reference for its tests.

Usage: python -I export_rows.py <corpus.txt> <out_dir> <word> ...
Counts every pair of words at most 5 apart, both ways round, without weights or
subsampling, over the words seen 5 times or more. Writes to <out_dir>:
  rows.bin         gzipped by run.sh. Four uint32: magic "ROWS", N words, R rows,
                   bytes of text; the N words joined by newlines (those that met
                   a row's word, by falling count); pad to 4; N uint32 row sums;
                   one uint32, the sum of the table; then for each row four
                   uint32 (its word's place in the N words, its word's row sum,
                   the number n of entries, 0), n uint16 places, n uint16 counts
  rows-check.json  leading neighbours of each row at several settings
"""
import json, os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from counts import cooc, read

corpus, out, targets = sys.argv[1], sys.argv[2], sys.argv[3:]
vocab, cnt, ids, sent = read(corpus)
ix = {w: i for i, w in enumerate(vocab)}
X = cooc(ids, sent, len(vocab), [1] * 5).tocsr()
X.sort_indices()
sums = np.asarray(X.sum(1)).ravel()
total = sums.sum()
rows = {w: (X[ix[w]].indices, X[ix[w]].data) for w in targets}
used = np.unique(np.concatenate([j for j, _ in rows.values()] + [[ix[w] for w in targets]]))
place = {int(j): n for n, j in enumerate(used)}
text = "\n".join(vocab[j] for j in used).encode()
assert len(used) < 65536
with open(f"{out}/rows.bin", "wb") as f:
    f.write(struct.pack("<4I", 0x53574F52, len(used), len(targets), len(text)) + text + b"\0" * (-len(text) % 4))
    f.write(sums[used].astype("<u4").tobytes() + struct.pack("<I", int(total)))
    for w, (j, n) in rows.items():
        f.write(struct.pack("<4I", place[ix[w]], int(sums[ix[w]]), len(j), 0))
        f.write(np.array([place[int(a)] for a in j], "<u2").tobytes() + n.astype("<u2").tobytes())

check = dict(total=int(total), table=dict(words=len(vocab), filled=int(X.nnz)), rows=[])
for w, (j, n) in rows.items():
    chance = sums[ix[w]] * sums[j] / total
    pmi = np.round(np.log2(n / chance), 9)  # equal ratios stay equal
    tops = {}
    for by in ("count", "pmi"):
        for least in (1, 5, 20, 100):
            k = np.flatnonzero(n >= least)
            key = (-n[k],) if by == "count" else (-n[k], -pmi[k])
            k = k[np.lexsort((k,) + key)][:10]
            tops[f"{by} {least}"] = [[vocab[j[a]], int(n[a]), round(float(chance[a]), 5)] for a in k]
    check["rows"].append(dict(word=w, seen=int(cnt[ix[w]]), neighbours=len(j), below=int((pmi < 0).sum()), tops=tops))
json.dump(check, open(f"{out}/rows-check.json", "w"))
print(len(used), "words", total, X.nnz)
