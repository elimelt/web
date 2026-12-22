"""Fixture for test/als-matrix.test.mjs: regularized alternating least squares
written again in NumPy, run from the figure's initialization on its
goodbooks-10k matrix and on random matrices, with biases off and on.

  python3 test/als-matrix.gen.py > test/als-matrix.fixture.json
"""
import json, os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MATRIX = os.path.join(HERE, "../../../../content/ml/recommender-systems/recommender-systems-als-matrix/matrix.json")
K = 2

def init(nu, ni):
    X = np.array([[((u * 3 + f * 5) % 7 - 3) / 10 for f in range(K)] for u in range(nu)], float)
    Y = np.array([[((i * 5 + f * 3) % 9 - 4) / 10 for f in range(K)] for i in range(ni)], float)
    return X, Y

def als(R, lam, biases, sweeps):
    R = np.array(R, float)
    M = R > 0
    nu, ni = R.shape
    mu = R[M].mean() if biases and M.any() else 0.0
    X, Y = init(nu, ni)
    bu, bi = np.zeros(nu), np.zeros(ni)
    def half(A, Rm, Mm, b_other, other):
        out_f, out_b = np.zeros_like(A), np.zeros(A.shape[0])
        for a in range(A.shape[0]):
            idx = np.flatnonzero(Mm[a])
            Z = other[idx]
            target = Rm[a, idx] - mu - (b_other[idx] if biases else 0)
            if biases:
                Z = np.hstack([np.ones((len(idx), 1)), Z])
            theta = np.linalg.solve(Z.T @ Z + lam * np.eye(Z.shape[1]), Z.T @ target)
            if biases:
                out_b[a], out_f[a] = theta[0], theta[1:]
            else:
                out_f[a] = theta
        return out_f, out_b
    for _ in range(sweeps):
        X, bu = half(X, R, M, bi, Y)
        Y, bi = half(Y, R.T, M.T, bu, X)
    P = mu + (bu[:, None] + bi[None, :] if biases else 0) + X @ Y.T
    return {"X": X.tolist(), "Y": Y.tolist(), "bu": bu.tolist(), "bi": bi.tolist(), "pred": P.tolist()}

def main():
    with open(MATRIX) as fh:
        base = json.load(fh)["ratings"]
    rng = np.random.default_rng(2009)
    cases = []
    for lam in (0.1, 1.0, 5.0):
        for biases in (False, True):
            for sweeps in (1, 3, 40):
                cases.append({"R": base, "lambda": lam, "biases": biases, "sweeps": sweeps, **als(base, lam, biases, sweeps)})
    for _ in range(20):
        nu, ni = int(rng.integers(2, 9)), int(rng.integers(2, 11))
        R = (rng.integers(1, 6, size=(nu, ni)) * (rng.random((nu, ni)) < 0.55)).tolist()
        lam = float(rng.choice([0.05, 0.5, 2.0]))
        biases = bool(rng.random() < 0.5)
        cases.append({"R": R, "lambda": lam, "biases": biases, "sweeps": 25, **als(R, lam, biases, 25)})
    print(json.dumps({"generator": "test/als-matrix.gen.py", "cases": cases}))

if __name__ == "__main__":
    main()
