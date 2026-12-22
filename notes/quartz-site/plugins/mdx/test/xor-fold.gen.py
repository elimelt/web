"""Reference verdicts for test/xor-fold.test.mjs, written to
xor-fold.fixture.json: for random placements of the two hidden units' lines,
the hidden-space images of the four XOR inputs and whether scipy's linprog
finds an output line with (2t - 1)(v . h + c) >= 1 for every input.

  uv run --with scipy python xor-fold.gen.py
"""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], float)
T = np.array([0, 1, 1, 0])
rng = np.random.default_rng(11)

cases = []
for k in range(400):
    W = rng.normal(size=(2, 2)) * rng.choice([0.5, 1, 2])
    b = rng.normal(size=2)
    if k % 4 == 0:  # lines through grid points, where inputs often collide
        W = rng.integers(-2, 3, size=(2, 2)).astype(float)
        b = rng.integers(-2, 3, size=2).astype(float)
        if not W[0].any() or not W[1].any():
            continue
    H = np.maximum(X @ W.T + b, 0)
    s = 2 * T - 1
    A = -np.column_stack([s * H[:, 0], s * H[:, 1], s])
    res = linprog(np.zeros(3), A_ub=A, b_ub=-np.ones(4), bounds=[(None, None)] * 3, method="highs")
    cases.append({"W": W.tolist(), "b": b.tolist(), "H": H.tolist(), "separable": bool(res.status == 0)})

Path(__file__).with_name("xor-fold.fixture.json").write_text(json.dumps(cases))
print(len(cases), "cases,", sum(c["separable"] for c in cases), "separable")
