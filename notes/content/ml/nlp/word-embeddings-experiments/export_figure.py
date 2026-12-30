"""Export the figure's vectors and a NumPy reference for its tests.

Usage: python -I export_figure.py <model.kv> <questions-words.txt> <out_dir> <N> <word> <a> <b> <c>
Writes:
  vectors.bin        (gzipped afterwards by run.sh) the N most frequent words, their unit vectors quantized to
                     int8 (each row scaled so its largest entry is 127), and the
                     analogy questions whose four words are all among the N
  initial.json       what the figure shows before its script runs
  figure-check.json  neighbours, analogies and accuracies computed here with
                     NumPy in float64 on the decoded vectors, for the tests
  quantization.json  how far the int8 vectors move neighbours and accuracy
"""
import json, struct, sys
import numpy as np
from gensim.models import KeyedVectors

kvp, qpath, out, N = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
init_word, init_q = sys.argv[5], sys.argv[6:9]
kv = KeyedVectors.load(kvp)
words = kv.index_to_key[:N]
idx = {w: i for i, w in enumerate(words)}
F = kv.get_normed_vectors()[:N].astype(np.float64)
d = F.shape[1]
Q8 = np.rint(F / np.abs(F).max(1, keepdims=True) * 127).astype(np.int8)
E = Q8.astype(np.float64)
E /= np.linalg.norm(E, axis=1, keepdims=True)

sections, qs = [], []
for line in open(qpath):
    if line.startswith(":"):
        sections.append(line[1:].strip())
        continue
    ws = line.lower().split()
    if all(w in idx for w in ws):
        qs.append([idx[w] for w in ws] + [len(sections) - 1])
used = sorted({q[4] for q in qs})
remap = {s: i for i, s in enumerate(used)}
sec_names = [sections[s] for s in used]
qs = np.array([q[:4] + [remap[q[4]]] for q in qs], dtype=np.int64)

wb = "\n".join(words).encode()
sb = "\n".join(sec_names).encode()
with open(f"{out}/vectors.bin", "wb") as f:
    f.write(struct.pack("<6I", 0x424D4557, N, d, len(qs), len(wb), len(sb)))
    f.write(wb)
    f.write(sb)
    f.write(Q8.tobytes())
    f.write(qs[:, :4].astype("<u2").tobytes())
    f.write(qs[:, 4].astype(np.uint8).tobytes())

def neighbours(M, i, k):
    s = M @ M[i]
    s[i] = -np.inf
    o = np.argsort(-s, kind="stable")[:k]
    return o.tolist(), s[o].tolist()

def analogy(M, a, b, c, k, exclude):
    t = M[b] - M[a] + M[c]
    s = M @ t / np.linalg.norm(t)
    if exclude:
        s[[a, b, c]] = -np.inf
    o = np.argsort(-s, kind="stable")[:k]
    return o.tolist(), s[o].tolist()

def accuracy(M, exclude):
    t = M[qs[:, 1]] - M[qs[:, 0]] + M[qs[:, 2]]
    s = t @ M.T
    top_in = s.argmax(1)
    if exclude:
        r = np.arange(len(qs))
        for j in range(3):
            s[r, qs[:, j]] = -np.inf
    top = s.argmax(1)
    ok = top == qs[:, 3]
    per = [[int(ok[qs[:, 4] == j].sum()), int((qs[:, 4] == j).sum())] for j in range(len(sec_names))]
    sc = M[qs[:, 2]] @ M.T
    r = np.arange(len(qs))
    sc[r, qs[:, 2]] = -np.inf
    only_c_free = int((sc.argmax(1) == qs[:, 3]).sum())
    for j in range(2):
        sc[r, qs[:, j]] = -np.inf
    only_c = int((sc.argmax(1) == qs[:, 3]).sum())
    isq = (top_in == qs[:, 0]) | (top_in == qs[:, 1]) | (top_in == qs[:, 2])
    return dict(correct=int(ok.sum()), total=len(qs), sections=per,
                top_is_query=int(isq.sum()), top_is_c=int((top_in == qs[:, 2]).sum()),
                top_is_b=int((top_in == qs[:, 1]).sum()), only_c=only_c, only_c_free=only_c_free)

probe = [w for w in ["good", "king", "cheap", "bank", "monday", "france", "london", "water",
                     "red", "said", "computer", "mother", "small", "money", "oil", "god"] if w in idx]
quads = [q for q in [("man", "king", "woman"), ("he", "his", "she"), ("good", "better", "bad"),
                     ("go", "went", "see"), ("france", "paris", "japan"), ("boy", "girl", "father"),
                     ("small", "smaller", "large"), ("big", "bigger", "small"), ("dollar", "dollars", "year"),
                     ("france", "french", "china")] if all(w in idx for w in q)]

check = dict(n=N, d=d, sections=sec_names, words_sha=None,
             neighbours=[dict(word=w, **dict(zip(["idx", "cos"], neighbours(E, idx[w], 10)))) for w in probe],
             analogies=[dict(q=list(q), **{m: dict(zip(["idx", "cos"], analogy(E, *[idx[w] for w in q], 5, m == "excl")))
                                           for m in ["excl", "incl"]}) for q in quads],
             accuracy=dict(excl=accuracy(E, True), incl=accuracy(E, False)))
json.dump(check, open(f"{out}/figure-check.json", "w"))

def ranks(M, a, b, c):
    t = M[b] - M[a] + M[c]
    s = M @ t / np.linalg.norm(t)
    return [int((s > s[i]).sum() + ((s == s[i]) & (np.arange(len(s)) < i)).sum() + 1) for i in (a, b, c)]

ia = [idx[w] for w in init_q]
named = lambda r: [[words[i], round(c, 6)] for i, c in zip(*r)]
initial = dict(n=N, d=d, questions=len(qs), word=init_word,
               neighbours=named(neighbours(E, idx[init_word], 10)),
               analogy=dict(q=init_q, ranks=ranks(E, *ia),
                            excl=named(analogy(E, *ia, 5, True)), incl=named(analogy(E, *ia, 5, False))),
               accuracy={m: {k: v for k, v in check["accuracy"][m].items() if k != "sections"} for m in ("excl", "incl")})
json.dump(initial, open(f"{out}/initial.json", "w"), indent=1)

# How much int8 moves things, against the float32 vectors restricted to the same words.
Ff = F / np.linalg.norm(F, axis=1, keepdims=True)
over = []
for i in range(N):
    a, _ = neighbours(Ff, i, 10)
    b, _ = neighbours(E, i, 10)
    over.append(len(set(a) & set(b)) / 10)
qstat = dict(mean_top10_overlap=float(np.mean(over)), min_top10_overlap=float(np.min(over)),
             float_acc_excl=accuracy(Ff, True)["correct"], int8_acc_excl=check["accuracy"]["excl"]["correct"],
             float_acc_incl=accuracy(Ff, False)["correct"], int8_acc_incl=check["accuracy"]["incl"]["correct"],
             questions=len(qs), bytes=len(wb) + len(sb) + Q8.nbytes + qs.shape[0] * 9 + 24)
json.dump(qstat, open(f"{out}/quantization.json", "w"), indent=1)
print(json.dumps(qstat))
print("sections", list(zip(sec_names, [p[1] for p in check["accuracy"]["excl"]["sections"]])))
print("excl", check["accuracy"]["excl"]["correct"], "incl", check["accuracy"]["incl"]["correct"], "of", len(qs))
for a in check["analogies"]:
    print(a["q"], [words[i] for i in a["excl"]["idx"]], [words[i] for i in a["incl"]["idx"]])
for n in check["neighbours"]:
    print(n["word"], [words[i] for i in n["idx"]])
