"""Word vectors from counts: raw, PPMI, and PPMI cut to 100 numbers by SVD.

Usage: python -I counts.py <corpus.txt> <test_data_dir> <out.jsonl> <seed> [save.npz]
Counts pairs as gensim's skip-gram sees them (window 5, a pair d words apart
kept with probability (6 - d) / 5, here as a weight; frequent words subsampled
at 1e-4 with the seed; words seen 5 times or more), and evaluates each set of
vectors on the questions and pairs that train.py uses, by the same rules.
"""
import json, os, sys
from collections import Counter
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import svds
from scipy.stats import spearmanr

WINDOW, SAMPLE, MIN_COUNT, RESTRICT = 5, 1e-4, 5, 30000


def read(corpus, gensim_order=False):
    """gensim puts the word seen last first among equally common ones; which words count as the
    30,000 commonest, and so which questions are asked, depends on it."""
    sents = [line.split() for line in open(corpus)]
    cnt = Counter(w for s in sents for w in s)
    if gensim_order:
        vocab = [w for w, c in cnt.items() if c >= MIN_COUNT]
        vocab = [vocab[i] for i in np.lexsort((-np.arange(len(vocab)), [-cnt[w] for w in vocab]))]
    else:
        vocab = [w for w, c in cnt.most_common() if c >= MIN_COUNT]
    ix = {w: i for i, w in enumerate(vocab)}
    ids, sent = [], []
    for n, s in enumerate(sents):
        a = [ix[w] for w in s if w in ix]
        ids += a
        sent += [n] * len(a)
    return vocab, np.array([cnt[w] for w in vocab]), np.array(ids), np.array(sent)


def cooc(ids, sent, V, weights):
    """weights[d-1] is what a pair d words apart counts for."""
    X = sp.csr_matrix((V, V))
    for d, w in enumerate(weights, 1):
        ok = sent[d:] == sent[:-d]
        a, b = ids[:-d][ok], ids[d:][ok]
        M = sp.coo_matrix((np.full(len(a), w), (a, b)), shape=(V, V)).tocsr()
        X = X + M + M.T
    return X


def subsampled(cnt, ids, sent, seed):
    f = cnt / cnt.sum()
    keep = np.minimum(1, (np.sqrt(f / SAMPLE) + 1) * SAMPLE / f)
    m = np.random.default_rng(seed).random(len(ids)) < keep[ids]
    return ids[m], sent[m]


def pmi(X):
    X = X.tocoo()
    r, c = np.asarray(X.sum(1)).ravel(), np.asarray(X.sum(0)).ravel()
    return X.row, X.col, np.log(X.data * c.sum() / (r[X.row] * c[X.col]))


def ppmi(X):
    i, j, v = pmi(X)
    k = v > 0
    return sp.csr_matrix((v[k], (i[k], j[k])), shape=X.shape)


SEMANTIC = {"capital-common-countries", "capital-world", "currency", "city-in-state", "family"}


def questions(test, ix):
    """The questions, and which of them are about meaning rather than grammar."""
    q, sem = [], []
    for line in open(os.path.join(test, "questions-words.txt")):
        t = line.lower().split()
        if line[0] == ":":
            section = t[-1]
        elif all(ix.get(w, RESTRICT) < RESTRICT for w in t):
            q.append([ix[w] for w in t])
            sem.append(section in SEMANTIC)
    return np.array(q), np.array(sem)


def pairs(test, name, ix):
    out = []
    for line in open(os.path.join(test, name)):
        t = line.lower().split()
        if line[0] != "#" and len(t) == 3 and all(ix.get(w, RESTRICT) < RESTRICT for w in t[:2]):
            out.append((ix[t[0]], ix[t[1]], float(t[2])))
    return out


def evaluate(M, q, sem, sims, pair):
    M = sp.csr_matrix(M[:RESTRICT]) if sp.issparse(M) else M[:RESTRICT]
    n = np.sqrt(np.asarray(M.multiply(M).sum(1)).ravel()) if sp.issparse(M) else np.linalg.norm(M, axis=1)
    n[n == 0] = 1
    if sp.issparse(M):
        M = (sp.diags(1 / n) @ M).tocsr().astype(np.float32)
        T = M.T.tocsr()
        score = lambda b: ((M[b[:, 1]] - M[b[:, 0]] + M[b[:, 2]]) @ T).toarray()
        cos = lambda a, b: M[a].multiply(M[b]).sum()
    else:
        M = (M / n[:, None]).astype(np.float32)
        score = lambda b: (M[b[:, 1]] - M[b[:, 0]] + M[b[:, 2]]) @ M.T
        cos = lambda a, b: float(M[a] @ M[b])
    ok = []
    for s in range(0, len(q), 250):
        b = q[s:s + 250]
        S, r = score(b), np.arange(len(b))
        for j in range(3):
            S[r, b[:, j]] = -9
        ok.append(S.argmax(1) == b[:, 3])
    ok = np.concatenate(ok)
    share = lambda v: round(float(v.mean()), 4)
    rho = lambda P: float(spearmanr([cos(a, b) for a, b, _ in P], [x for *_, x in P])[0])
    return dict(questions=len(q), analogy=share(ok), semantic=share(ok[sem]), syntactic=share(ok[~sem]),
                **{k: round(rho(P), 4) for k, P in sims.items()}, boat_ship=round(float(cos(*pair)), 3))


if __name__ == "__main__":
    corpus, test, out, seed = *sys.argv[1:4], int(sys.argv[4])
    vocab, cnt, ids, sent = read(corpus, gensim_order=True)
    ix = {w: i for i, w in enumerate(vocab)}
    q, sem = questions(test, ix)
    sims = dict(ws353=pairs(test, "wordsim353.tsv", ix), simlex=pairs(test, "simlex999.txt", ix))
    X = cooc(*subsampled(cnt, ids, sent, seed), len(vocab), [(WINDOW + 1 - d) / WINDOW for d in range(1, WINDOW + 1)])

    def report(name, M, **kw):
        row = dict(vectors=name, seed=seed, **kw, **evaluate(M, q, sem, sims, (ix["boat"], ix["ship"])))
        print(json.dumps(row), flush=True)
        with open(out, "a") as f:
            f.write(json.dumps(row) + "\n")

    P = ppmi(X)
    U, S, _ = svds(P, 100, random_state=seed)
    if len(sys.argv) > 5:
        np.savez(sys.argv[5], vocab=vocab, vectors=(U * S ** 0.5)[:RESTRICT].astype(np.float32))
    for p in (1, 0.5, 0):
        report("ppmi svd", U * S ** p, power=p)
    report("raw counts", X, columns=len(vocab), nonzero=X.nnz)
    report("ppmi", P, nonzero=P.nnz)
