"""Reference values for test/softmax-regions.test.mjs, written to
softmax-regions.fixture.json:

- L2-penalized multinomial logistic regression fitted by scikit-learn
  (LogisticRegression, lbfgs, multinomial loss, no separate intercept: the
  bias is the third feature, so it is penalized as in the note) on random
  review sets; sklearn minimizes C * sum(loss) + |W|^2 / 2, which is the
  figure's sum(loss) + lambda |W|^2 at C = 1 / (2 lambda);
- strict linear separability of random review sets, decided by
  scipy.optimize.linprog on (w_y - w_k) . phi_i >= 1.

  uv run --with scikit-learn --with scipy python softmax-regions.gen.py
"""
import json
import warnings
from pathlib import Path

import numpy as np
from scipy.optimize import linprog
from sklearn.linear_model import LogisticRegression

LAMBDA = 0.5
warnings.simplefilter("ignore", FutureWarning)
rng = np.random.default_rng(7)


def sets(n_sets):
    out = []
    while len(out) < n_sets:
        n = int(rng.integers(4, 14))
        pts = [(int(rng.integers(0, 7)), int(rng.integers(0, 7)), int(rng.integers(0, 3))) for _ in range(n)]
        out.append(pts)
    return out


def phi(p):
    return [p[0], p[1], 1.0]


def separable(pts):
    rows = []
    for x, y, c in pts:
        for k in range(3):
            if k == c:
                continue
            r = np.zeros(9)
            r[c * 3:c * 3 + 3] += phi((x, y))
            r[k * 3:k * 3 + 3] -= phi((x, y))
            rows.append(-r)
    res = linprog(np.zeros(9), A_ub=np.array(rows), b_ub=-np.ones(len(rows)), bounds=[(None, None)] * 9, method="highs")
    return bool(res.status == 0)


fits = []
for pts in sets(40):
    if len({c for _, _, c in pts}) < 3:
        continue
    X = np.array([phi(p) for p in pts])
    y = np.array([p[2] for p in pts])
    clf = LogisticRegression(C=1 / (2 * LAMBDA), fit_intercept=False, tol=1e-12, max_iter=10000)
    clf.fit(X, y)
    fits.append({"pts": pts, "W": clf.coef_.tolist()})

seps = []
for pts in sets(300):
    seps.append({"pts": pts, "separable": separable(pts)})

out = {"lambda": LAMBDA, "fits": fits, "separability": seps}
Path(__file__).with_name("softmax-regions.fixture.json").write_text(json.dumps(out))
print(len(fits), "fits;", sum(s["separable"] for s in seps), "of", len(seps), "separable")
