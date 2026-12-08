"""Gradient check from the note, then every parameter, in float64 and float32.

Run: python gradcheck.py > results/gradcheck.txt
"""
import numpy as np

from mlp import MLP


def rel(a, n):
    d = max(abs(a), abs(n))
    return 0.0 if d == 0 else abs(a - n) / d


def check_all(model, X, y, h):
    _, grads = model.loss_and_grads(X, y)
    errs = []
    for name in ("W1", "b1", "W2", "b2"):
        P = getattr(model, name)
        for idx in np.ndindex(P.shape):
            orig = P[idx]
            P[idx] = orig + h
            lp, _ = model.loss_and_grads(X, y)
            P[idx] = orig - h
            lm, _ = model.loss_and_grads(X, y)
            P[idx] = orig
            errs.append(rel(float(grads[name][idx]), float((lp - lm) / (2 * h))))
    return np.array(errs)


rng = np.random.default_rng(1)
X = rng.normal(size=(16, 8))
y = rng.integers(0, 4, size=16)
model = MLP(8, 32, 4)
loss0, grads = model.loss_and_grads(X, y)
med = np.median(np.concatenate([np.abs(v).ravel() for v in grads.values()]))
print(f"loss {loss0:.4f}, median |grad| {med:.4f}, loss change at h=1e-5 ~ {2e-5 * med:.2e}, "
      f"float32 ulp at loss {np.spacing(np.float32(loss0)):.2e}")

for name, (i, j) in (("W1", (1, 2)), ("W2", (1, 2))):
    P = getattr(model, name)
    h = 1e-5
    orig = P[i, j]
    P[i, j] = orig + h; lp, _ = model.loss_and_grads(X, y)
    P[i, j] = orig - h; lm, _ = model.loss_and_grads(X, y)
    P[i, j] = orig
    numeric = (lp - lm) / (2 * h)
    print(f"{name}[{i},{j}] analytic {grads[name][i, j]:.8f} numeric {numeric:.8f} "
          f"rel {rel(grads[name][i, j], numeric):.2e}")

errs = check_all(model, X, y, 1e-5)
print(f"float64 h=1e-5: {errs.size} params, max rel {errs.max():.2e}, "
      f"median {np.median(errs):.2e}")

# The same check in float32: cast parameters and data, keep h.
for h in (1e-5, 1e-3, 1e-2):
    m32 = MLP(8, 32, 4)
    for name in ("W1", "b1", "W2", "b2"):
        setattr(m32, name, getattr(m32, name).astype(np.float32))
    e32 = check_all(m32, X.astype(np.float32), y, np.float32(h))
    print(f"float32 h={h:g}: max rel {e32.max():.2e}, median {np.median(e32):.2e}, "
          f"share > 1e-2 {np.mean(e32 > 1e-2):.3f}")
print("numpy", np.__version__)
