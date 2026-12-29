"""How close does a trained skip-gram model come to PMI - log k?

Usage: python -I pmi_fit.py <corpus.txt> <out.jsonl> <dim> <epochs>
Negatives are drawn in proportion to word counts (ns_exponent=1), the case the
theorem is stated for. Compares the dot product of word vector and context
vector with PMI - log 5 over pairs that met often enough in the counts.
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from gensim.models import Word2Vec
from gensim.models.word2vec import LineSentence
from scipy.stats import pearsonr
from counts import WINDOW, cooc, pmi, read, subsampled

corpus, out, dim, epochs = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
K = 5
vocab, cnt, ids, sent = read(corpus)
X = cooc(*subsampled(cnt, ids, sent, 1), len(vocab), [(WINDOW + 1 - d) / WINDOW for d in range(1, WINDOW + 1)])
i, j, v = pmi(X)
met = X.tocoo().data
m = Word2Vec(LineSentence(corpus), sg=1, vector_size=dim, window=WINDOW, negative=K, hs=0, sample=1e-4,
             min_count=5, epochs=epochs, seed=1, workers=2, ns_exponent=1.0)
at = np.array([m.wv.key_to_index[w] for w in vocab])
W, C = m.wv.vectors[at], m.syn1neg[at]
for least in (5, 20, 100):
    k = met >= least
    dot, want = (W[i[k]] * C[j[k]]).sum(1), v[k] - np.log(K)
    row = dict(dim=dim, epochs=epochs, least=least, pairs=int(k.sum()), pearson=round(float(pearsonr(dot, want)[0]), 3),
               mean_gap=round(float((dot - want).mean()), 3), mean_abs_gap=round(float(np.abs(dot - want).mean()), 3))
    print(json.dumps(row), flush=True)
    with open(out, "a") as f:
        f.write(json.dumps(row) + "\n")
