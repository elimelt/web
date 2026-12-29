"""Second measure: is the next liked book among ten?  python3 next.py ratings.csv filled|settings|every

Each reader's last liked book is hidden from every model. Writes results/next-*.json.
"""
import json, sys
import numpy as np, torch
from common import *

torch.set_num_threads(2)
u, i, r = load(sys.argv[1])
part = sys.argv[2]
rows = np.arange(len(r))
last = last_liked(u, r, rows)
users = np.nonzero(last >= 0)[0]
target = np.where(last >= 0, i[last], -1)
rest = np.setdiff1d(rows, last[last >= 0])
U, I, Rr = u[rest], i[rest], r[rest]
seen = csr(U, I, np.ones(len(U)))
like = Rr >= 4
X = csr(U[like], I[like], np.ones(like.sum()))
count = np.bincount(I, minlength=NI)
res, L = {"readers": len(users)}, {}


def test(name, score, top=False):
    p, lists = places(score, users, seen, target, top=10)
    hit = p < 10
    t = lists[np.random.default_rng(0).permutation(len(lists))]
    shared = np.mean([len(np.intersect1d(a, b)) for a, b in zip(t[:5000], t[5000:10000])])
    offered = np.bincount(lists.ravel(), minlength=NI)
    res.setdefault(name, []).append(dict(
        hit10=float(hit.mean()), se=float(hit.std() / len(hit) ** .5), hit50=float((p < 50).mean()),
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
    k, lam, power = best_star_setting()
    m = star_model(U, I, Rr, 0, 0, 0, 5, 0)
    test("averages", lambda q: np.tile(m[2].numpy(), (len(q), 1)))
    top1000 = count >= np.sort(count)[-1000]
    test("averages, 1,000 most rated", lambda q: np.tile(np.where(top1000, m[2].numpy(), -1e9), (len(q), 1)))
    for seed in range(3):
        m = star_model(U, I, Rr, k, lam, power, 10, seed)
        test("factors, filled cells", stars_score(m))
        if not seed:
            test("factors, filled cells, 1,000 most rated", stars_score(m, top1000))
elif part == "settings":                              # does any other setting of the star model do better?
    for k, lam, power in ((20, 15, 0), (50, 20, 0), (100, 25, 0), (50, .1, 1)):
        test(f"factors, filled cells, {k} {lam} {power}", stars_score(star_model(U, I, Rr, k, lam, power, 8, 0)))
else:
    test("bestsellers, rated", lambda q: np.tile(count, (len(q), 1)))
    for name, Z in (("rated", seen), ("liked", X)):       # stars thrown away, or 4-5 against the rest
        if name == "liked":
            test("bestsellers, liked", lambda q: np.tile(np.asarray(X.sum(0)).ravel(), (len(q), 1)))
        for seed in range(3 if name == "rated" else 1):
            a, b = ials(Z, 128, 30, 2, 15, seed)
            test(f"factors, every cell, {name}", lambda q: a[q] @ b.T)
        K = cosine(Z, 20)
        test(f"cosine, {name}", lambda q: Z[q] @ K)
        del K
        B = ease(Z, 100)
        test(f"item weights, {name}", lambda q: Z[q] @ B)
        del B
json.dump(res, open(f"results/next-{part}.json", "w"), indent=1)
np.savez_compressed(f"/home/claude/out/recsys/lists-{part}.npz", users=users, target=target[users],
                    **{n.replace(" ", "_"): v for n, v in L.items()})
