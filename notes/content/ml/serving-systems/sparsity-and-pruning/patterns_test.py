"""drop_units against a plain least-squares solver, and against removing nothing."""
import numpy as np

from patterns import drop_units

rng = np.random.default_rng(0)
X = rng.standard_normal((600, 64)) @ rng.standard_normal((64, 64))
W = rng.standard_normal((64, 10)).astype(np.float32)
H = X.T @ X
keep, cut = drop_units(W, H, 0.5, refit=False)
assert keep.sum() == 32 and np.array_equal(cut[keep], W[keep]) and not cut[~keep].any()
_, fit = drop_units(W, H, 0.5, refit=True, percdamp=0)
best = np.linalg.lstsq(X[:, keep], X @ W, rcond=None)[0]
assert np.allclose(fit[keep], best, atol=1e-4)
err = lambda V: np.linalg.norm(X @ (V - W))
assert err(fit) < err(cut)
assert np.array_equal(drop_units(W, H, 0, refit=False)[1], W)
print("ok")
