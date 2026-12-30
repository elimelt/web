"""combined.sparse_round without rounding must be prune.sparsegpt_one, without
pruning must be quant.gptq_one, and with both must keep the promised values."""
import numpy as np

import combined
import prune
from run import quant

rng = np.random.default_rng(0)
X = rng.standard_normal((900, 256)) @ rng.standard_normal((256, 256)) + rng.standard_normal((900, 256))
H = X.T @ X
W = rng.standard_normal((256, 40)).astype(np.float32)

ours, _ = combined.sparse_round(W, H, "0.5", None)
theirs, _ = prune.sparsegpt_one(W, H, "0.5")
assert np.allclose(ours, theirs, atol=1e-6)

for bits in (2, 3, 4):
    ours, _ = combined.sparse_round(W, H, None, bits)
    assert np.allclose(ours, quant.gptq_one(W, H, bits, 128), atol=1e-6)

both, mask = combined.sparse_round(W, H, "0.5", 4)
assert mask.mean() == 0.5 and np.all(both[~mask] == 0)
for c in range(40):
    for g in (0, 128):
        assert len(np.unique(both[g : g + 128, c])) <= 16  # 16 values and no more
two4, mask = combined.sparse_round(W, H, "2:4", 4)
assert np.all(mask.reshape(64, 4, 40).sum(1) == 2) and np.all(two4[~mask] == 0)

err = lambda V: float(np.linalg.norm(X @ (V - W)) / np.linalg.norm(X @ W))
sep = quant.quant_weight(prune.sparsegpt_one(W, H, "0.5")[0], 4, 128, sym=False)
assert err(both) < err(sep)  # rounding inside the loop beats rounding afterwards
assert combined.bits_per_weight(0.5, 4, True) == combined.bits_per_weight(1, 3, False) == 3.25
assert combined.bits_per_weight(0.25, 4, True) == combined.bits_per_weight(1, 2, False) == 2.25
print("ok")
