"""Train one word2vec model with gensim and evaluate it.

Usage: python -I train.py <corpus.txt> <test_data_dir> <out.jsonl> sg dim window negative seed [epochs] [save.kv]
Evaluations:
  analogy  3CosAdd on questions-words.txt, the three query words excluded,
           questions whose four words are among the 30,000 most frequent;
           equals gensim's evaluate_word_analogies (CHECK_GENSIM=1 asserts it)
  noexcl   the same questions with the query words left in the candidate set
  ws353, simlex  Spearman correlation via evaluate_word_pairs
"""
import json, sys, time, os
import numpy as np
from gensim.models import Word2Vec
from gensim.models.word2vec import LineSentence

corpus, test, out = sys.argv[1:4]
sg, dim, window, neg, seed = map(int, sys.argv[4:9])
epochs = int(sys.argv[9]) if len(sys.argv) > 9 else 5
save = sys.argv[10] if len(sys.argv) > 10 else None
RESTRICT = 30000

t0 = time.time()
c0 = time.process_time()
m = Word2Vec(LineSentence(corpus), sg=sg, vector_size=dim, window=window, negative=neg,
             hs=0, sample=1e-4, min_count=5, epochs=epochs, seed=seed, workers=2)
train_s = time.time() - t0
train_cpu = time.process_time() - c0
kv = m.wv

qpath = os.path.join(test, "questions-words.txt")
sem_names = {"capital-common-countries", "capital-world", "currency", "city-in-state", "family"}
V = kv.get_normed_vectors()[:RESTRICT]
idx = {w: i for i, w in enumerate(kv.index_to_key[:RESTRICT])}
qs, is_sem, section = [], [], None
for line in open(qpath):
    if line.startswith(":"):
        section = line[1:].strip()
        continue
    a, b, c, d = line.lower().split()
    if all(w in idx for w in (a, b, c, d)):
        qs.append((idx[a], idx[b], idx[c], idx[d]))
        is_sem.append(section in sem_names)
q, is_sem = np.array(qs), np.array(is_sem)
# 3CosAdd: argmax over unit vectors of cos(x, b - a + c). With the query
# words excluded (the standard protocol) and with them left in.
ok_ex = np.zeros(len(q), bool)
only_c = np.zeros(len(q), bool)  # Linzen's ONLY-B: nearest neighbour of c, a b c excluded
ok_in = np.zeros(len(q), bool)
top_q = np.zeros(len(q), bool)
for s in range(0, len(q), 2000):
    blk = q[s:s + 2000]
    sims = (V[blk[:, 1]] - V[blk[:, 0]] + V[blk[:, 2]]) @ V.T
    top_in = sims.argmax(1)
    ok_in[s:s + len(blk)] = top_in == blk[:, 3]
    top_q[s:s + len(blk)] = (top_in == blk[:, 0]) | (top_in == blk[:, 1]) | (top_in == blk[:, 2])
    rows = np.arange(len(blk))
    for j in range(3):
        sims[rows, blk[:, j]] = -np.inf
    ok_ex[s:s + len(blk)] = sims.argmax(1) == blk[:, 3]
    nc = V[blk[:, 2]] @ V.T
    for j in range(3):
        nc[rows, blk[:, j]] = -np.inf
    only_c[s:s + len(blk)] = nc.argmax(1) == blk[:, 3]
score = ok_ex.mean()
if os.environ.get("CHECK_GENSIM"):
    g, _ = kv.evaluate_word_analogies(qpath, restrict_vocab=RESTRICT, case_insensitive=True)
    assert abs(g - score) < 1e-9, (g, score)
ws = kv.evaluate_word_pairs(os.path.join(test, "wordsim353.tsv"), restrict_vocab=RESTRICT, case_insensitive=True)
sl = kv.evaluate_word_pairs(os.path.join(test, "simlex999.txt"), restrict_vocab=RESTRICT, case_insensitive=True)

row = dict(sg=sg, dim=dim, window=window, negative=neg, seed=seed, epochs=epochs,
           vocab=len(kv), train_s=round(train_s, 1), train_cpu_s=round(train_cpu, 1),
           analogy=round(float(score), 4), semantic=round(float(ok_ex[is_sem].mean()), 4),
           syntactic=round(float(ok_ex[~is_sem].mean()), 4), n_sem=int(is_sem.sum()), n_syn=int((~is_sem).sum()),
           acc_noexcl=round(float(ok_in.mean()), 4), only_c=round(float(only_c.mean()), 4), top_is_query=round(float(top_q.mean()), 4),
           ws353=round(ws[1][0], 4), ws353_oov=ws[2], simlex=round(sl[1][0], 4), simlex_oov=sl[2])
with open(out, "a") as f:
    f.write(json.dumps(row) + "\n")
print(json.dumps(row))
if save:
    kv.save(save)
