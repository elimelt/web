"""python test_pruner.py: the cut printed in the note, against the full window with rows removed."""
import math
import torch
from pruner import N_CTX, fixed_margin, percent_kept, prune

rng = torch.Generator().manual_seed(0)
x, pos = torch.randn(2, N_CTX, 8, generator=rng), torch.randn(N_CTX, 8, generator=rng)
for tenths in range(1, 301):
    n_c = 5 * tenths
    for cut in [fixed_margin(tenths * 1600, k) for k in (10, 25, 50, 100)] + [percent_kept(tenths * 1600, p) for p in (0.05, 0.2, 0.4)]:
        y = prune(x, pos, cut)
        if cut is None:
            assert torch.equal(y, x + pos)
            continue
        start, end = cut
        # The same rows, picked out after the positions were added: each kept row has its own vector.
        keep = [i for i in range(N_CTX) if not start <= i < end]
        assert torch.equal(y, (x + pos)[:, keep])
        assert start >= n_c and end <= N_CTX and end - start >= 100
        assert abs((start - n_c) - (N_CTX - end)) == 0
assert fixed_margin(5 * 16000) == (300, 1450)       # 350 kept
assert fixed_margin(26 * 16000) == (1350, 1450) and fixed_margin(26 * 16000 + 1) is None
s, e = percent_kept(3 * 16000, 0.2)
assert s + N_CTX - e == 420
print("ok")
