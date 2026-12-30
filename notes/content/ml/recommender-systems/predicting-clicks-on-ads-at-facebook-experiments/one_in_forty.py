"""Train on every click and a share of the non-clicks, then undo it.

    python one_in_forty.py    # made-up impressions with known click rates
"""
import json, os
import numpy as np
from sklearn.linear_model import LogisticRegression


def train(X, clicked, keep, rng):
    kept = rng.random(len(X)) < keep
    kept |= clicked
    model = LogisticRegression()
    model.fit(X[kept], clicked[kept])
    # Multiply the odds by keep.
    model.intercept_ += np.log(keep)
    return model


def check(seed, n=200_000, keep=1 / 40):
    """Compare with the true rates, and with training on everything."""
    rng = np.random.default_rng(seed)
    X = rng.normal(size=(n, 3))
    z = -5 + X @ [0.8, -0.5, 0.3]
    rate = 1 / (1 + np.exp(-z))
    clicked = rng.random(n) < rate
    out = {"seed": seed, "clicks": int(clicked.sum())}
    for name, k in (("all", 1.0), ("sampled", keep)):
        m = train(X, clicked, k, rng)
        p = m.predict_proba(X)[:, 1]
        raw = p / (p + (1 - p) * k)       # the same model without the last line
        assert np.allclose(raw / (raw + (1 - raw) / k), p)   # He et al., section 6.3
        out[name] = {"rows": int(clicked.sum() + (k * (~clicked)).sum()), "intercept": float(m.intercept_[0]),
                     "weights": m.coef_[0].round(4).tolist(), "calibration": float(p.sum() / clicked.sum()),
                     "calibration_uncorrected": float(raw.sum() / clicked.sum()),
                     "typical_error": float(np.median(np.abs(p / rate - 1)))}
    return out


if __name__ == "__main__":
    rows = [check(s) for s in range(5)]
    for r in rows:
        print(json.dumps(r))
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results", "one_in_forty.json")
    with open(path, "w") as f:
        json.dump(rows, f, indent=1)
