"""Checks step.py and the note's numbers, and writes reference.json, which the
figures' tests compare themselves with.

    python3 check.py
"""
import json
from pathlib import Path

import numpy as np
import sklearn
import torch
from scipy.optimize import linprog
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import MultinomialNB

from step import step

rng = np.random.default_rng(7)
NINE = np.array([[2, -1.5, 0], [-1.5, 2, 0], [0, 0, 1.0]])
REVIEW, NEUTRAL = np.array([[2.0, 1, 1]]), np.array([[0.0, 0, 1]])


def probabilities(W, X):
    S = X @ W.T
    S = S - S.max(1, keepdims=True)
    return np.exp(S) / np.exp(S).sum(1, keepdims=True)


def by_autograd(W, X, Y, rate):
    w = torch.tensor(W, requires_grad=True)
    y = torch.tensor(Y.argmax(1))
    torch.nn.functional.cross_entropy(torch.tensor(X) @ w.T, y).backward()
    return (w - rate * w.grad).detach().numpy()


# 1. One step of the printed code is one step of PyTorch's.
for _ in range(200):
    n, d, k = rng.integers(1, 9), rng.integers(1, 7), rng.integers(2, 6)
    W, X = rng.normal(size=(k, d)) * 3, rng.normal(size=(n, d))
    Y = np.eye(k)[rng.integers(0, k, n)]
    assert np.allclose(step(W, X, Y, 0.3), by_autograd(W, X, Y, 0.3), atol=1e-12)
    assert np.allclose(step(W + 1000, X, Y), step(W, X, Y) + 1000, atol=1e-8)
print("step.py agrees with autograd on 200 random batches, and with itself 1000 higher")

# 2. The worked example.
p = probabilities(NINE, REVIEW)[0]
print("scores", (REVIEW @ NINE.T)[0], "probabilities", p.round(4), "loss", -np.log(p[2]).round(4))
print("corrections\n", ((NEUTRAL[0] - p)[:, None] * REVIEW).round(4))
W = NINE
for i in range(3):
    W = step(W, REVIEW, NEUTRAL)
    print("after step", i + 1, "neutral has", probabilities(W, REVIEW)[0, 2].round(4), "| columns add to", W.sum(0).round(12))
print("odds of positive against negative for one good word:", np.exp(3.5).round(1))

# 3. The table filled by counting, on the seventeen reviews of the second figure.
R = np.array([(3, 0, 0), (4, 1, 0), (5, 1, 0), (4, 2, 0), (5, 3, 0), (0, 1, 0),
              (0, 3, 1), (1, 4, 1), (0, 5, 1), (2, 4, 1), (1, 5, 1), (2, 0, 1),
              (0, 0, 2), (1, 0, 2), (1, 1, 2), (2, 2, 2), (2, 1, 2)])
X, y = R[:, :2].astype(float), R[:, 2]
nb = MultinomialNB().fit(X, y)
print("\nwords counted", nb.feature_count_.tolist(), "reviews", nb.class_count_.tolist())
print("counted table\n", np.c_[nb.feature_log_prob_, nb.class_log_prior_].round(3))
exact = dict(alpha=0, tol=1e-10, max_iter=100000)
lr = LogisticRegression(**exact).fit(X, y)
print("trained table, no penalty\n", np.c_[lr.coef_, lr.intercept_].round(3), "columns add to", lr.coef_.sum(0).round(6))
print("right on the seventeen: counted", int(nb.score(X, y) * 17), "trained", int(lr.score(X, y) * 17))
print("intercept has no penalty by default: intercepts under a huge penalty",
      LogisticRegression(alpha=1e9).fit(X, y).intercept_.round(3), "against", (np.log([6, 6, 5]) - np.log([6, 6, 5]).mean()).round(3))

# 4. Every good word counted under a second name as well.
twice, one = np.c_[X, X[:, 0]], np.array([[2.0, 1]])
for name, make in [("counted", lambda: MultinomialNB()), ("trained", lambda: LogisticRegression(**exact))]:
    a, b = make().fit(X, y), make().fit(twice, y)
    print(name, "2 good, 1 bad:", a.predict_proba(one)[0].round(3), "with the copy:", b.predict_proba(np.c_[one, one[:, 0]])[0].round(3))
    if name == "trained":
        print("  good-word weights", a.coef_[:, 0].round(3), "become", b.coef_[:, [0, 2]].round(3).tolist())


# 5. References for the figures.
def rows(reviews):
    for g, b, c in reviews:
        for k in range(3):
            if k != c:
                r = np.zeros(9)
                r[3 * c:3 * c + 3] += (g, b, 1)
                r[3 * k:3 * k + 3] -= (g, b, 1)
                yield r


def has_best(reviews):
    """No direction that hurts no review and helps one."""
    A = np.array(list(rows(reviews)))
    best = linprog(-A.sum(0), A_ub=-A, b_ub=np.zeros(len(A)), bounds=[(-1, 1)] * 9, method="highs")
    return bool(-best.fun < 1e-9)


def some_reviews():
    n = rng.integers(4, 16)
    return np.c_[rng.integers(0, 6, (n, 2)), rng.integers(0, 3, n)].tolist()


ledger = []
for _ in range(100):
    W, x, t = rng.normal(size=(3, 3)) * 2, np.r_[rng.integers(0, 4, 2), 1.0], int(rng.integers(0, 3))
    p = probabilities(W, x[None])[0]
    ledger.append(dict(W=W.tolist(), x=x.tolist(), truth=t, p=p.tolist(), loss=float(-np.log(p[t])),
                       next=step(W, x[None], np.eye(3)[[t]]).tolist()))
fits = []
for _ in range(20):
    r = some_reviews()
    if len({t for *_, t in r}) < 3:
        continue
    A = np.array(r, float)
    fit = LogisticRegression(alpha=1.0, fit_intercept=False, tol=1e-12, max_iter=10000).fit(np.c_[A[:, :2], np.ones(len(A))], A[:, 2])
    fits.append(dict(reviews=r, W=fit.coef_.tolist()))
sets = [some_reviews() for _ in range(200)] + [np.delete(R, i, 0).tolist() for i in range(17)] + [R.tolist()]
best = [dict(reviews=r, best=has_best(r)) for r in sets]
print("\nwithout one review there is no best table for", [R[i].tolist() for i in range(17) if not best[200 + i]["best"]],
      "| all seventeen:", best[-1]["best"], "| random sets with one:", sum(b["best"] for b in best[:200]), "of 200")
Path(__file__).with_name("reference.json").write_text(json.dumps(dict(ledger=ledger, fits=fits, best=best)))
print("numpy", np.__version__, "scikit-learn", sklearn.__version__, "torch", torch.__version__)
