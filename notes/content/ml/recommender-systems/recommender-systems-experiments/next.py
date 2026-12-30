"""Second measure: is the next liked book among ten?
python3 next.py ratings.csv books.csv filled|settings|bestsellers|vectors|cosine|ease

Each reader's last liked book is hidden from every model. Settings come from tune.py. Writes results/next-<part>.json,
and the lists of ten to $LISTS/<part>.npz when LISTS is set.
"""
import json, os, re, sys
import numpy as np, pandas as pd, torch
from common import *

torch.set_num_threads(2)
u, i, r = load(sys.argv[1])
part = sys.argv[3]
rows = np.arange(len(r))
last = last_liked(u, r, rows)
users = np.nonzero(last >= 0)[0]
target = np.where(last >= 0, i[last], -1)
rest = np.setdiff1d(rows, last[last >= 0])
U, I, Rr = u[rest], i[rest], r[rest]
seen = csr(U, I, np.ones(len(U)))
count = np.bincount(I, minlength=NI)

# "(Harry Potter, #2)" at the end of a title names the series
title = pd.read_csv(sys.argv[2]).set_index("book_id").title
found = [re.search(r"\(([^()#]*?),? *#", title[j + 1]) for j in range(NI)]
code = {n: k for k, n in enumerate(sorted({m[1] for m in found if m}))}
series = np.array([code[m[1]] if m else -1 for m in found])
has = np.zeros((NU, len(code)), bool)
k = series[I] >= 0
has[U[k], series[I[k]]] = True
known = (series[target[users]] >= 0) & has[users, series[target[users]]]     # the hidden book continues a series

res = {"readers": len(users), "continues_a_series": float(known.mean())}
L = {}


def test(name, score):
    p, lists = places(score, users, seen, target, top=10)
    hit = p < 10
    t = lists[np.random.default_rng(0).permutation(len(lists))]
    shared = np.mean([len(np.intersect1d(a, b)) for a, b in zip(t[:5000], t[5000:10000])])
    offered = np.bincount(lists.ravel(), minlength=NI)
    res.setdefault(name, []).append(dict(
        hit10=float(hit.mean()), se=float(hit.std() / len(hit) ** .5), hit50=float((p < 50).mean()),
        hit10_series=float(hit[known].mean()), hit10_other=float(hit[~known].mean()),
        median_place=float(np.median(p)) + 1, median_raters=float(np.median(count[lists])),
        shared_by_two_readers=float(shared), books_ever_offered=int((offered > 0).sum()),
        most_offered=[int(offered.argmax()) + 1, float(offered.max() / len(lists))]))
    L.setdefault(name, lists.astype(np.int16))
    print(name, res[name][-1], flush=True)


def stars_score(m, only=None):
    _, _, bi, x, y = m
    def f(q):
        S = (bi + x[torch.from_numpy(q)] @ y.T).numpy()
        if only is not None:
            S[:, ~only] = -1e9
        return S
    return f


if part == "filled":
    m = star_model(U, I, Rr, 0, 0, 0, 5, 0)
    test("averages", lambda q: np.tile(m[2].numpy(), (len(q), 1)))
    top1000 = count >= np.sort(count)[-1000]
    for seed in range(1):
        m = star_model(U, I, Rr, *best("stars"), 1, 10, seed)
        test("vectors, filled cells", stars_score(m))
        if not seed:
            test("vectors, filled cells, 1,000 most rated", stars_score(m, top1000))
elif part == "settings":                              # does any other setting of the star model do better?
    for k, lam, power in ((20, 15, 0), (50, 20, 0), (100, 25, 0), (50, .1, 1)):
        test(f"vectors, filled cells, {k} {lam} {power}", stars_score(star_model(U, I, Rr, k, lam, power, 8, 0)))
elif part == "bestsellers":
    test("bestsellers", lambda q: np.tile(count, (len(q), 1)))
elif part == "vectors":
    k, lam, alpha = best("vectors")
    spec = spectrum(seen)
    for length in (128, 1024, k):
        test(f"vectors, every cell, {length} {lam} {alpha}", cell_scores(seen, length, lam, alpha, spec))
else:
    like = Rr >= 4
    for name, Z in (("rated", seen), ("liked", csr(U[like], I[like], np.ones(like.sum())))):
        chosen = best(part + ("-liked" if name == "liked" else ""))
        for s in [chosen[0]] + ([20] if (part, name) == ("cosine", "rated") else []):
            B = cosine(Z, s) if part == "cosine" else ease(Z, s)
            test(f"{part}, {name}, {s}", lambda q: Z[q] @ B)
            del B
json.dump(res, open(f"results/next-{part}.json", "w"), indent=1)
if "LISTS" in os.environ:
    np.savez_compressed(f"{os.environ['LISTS']}/{part}.npz", users=users, target=target[users],
                        **{n.replace(" ", "_"): v for n, v in L.items()})
