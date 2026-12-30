"""sharded_loss.py against torch's cross_entropy on the whole logits, value and gradient.

  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 sharded_loss_check.py
"""

import os
import sys

import torch
import torch.distributed as dist
import torch.nn.functional as F

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sharded_loss import sharded_loss  # noqa: E402

dist.init_process_group("gloo")
rank, t = dist.get_rank(), dist.get_world_size()
worst = torch.zeros(2, dtype=torch.float64)
for seed in range(20):
    g = torch.Generator().manual_seed(seed)
    # A scale of 300 overflows exp() in float64 unless the largest logit is subtracted first.
    z = torch.randn(16, 64 * t, generator=g, dtype=torch.float64) * (300 if seed % 2 else 3)
    target = torch.randint(0, 64 * t, (16,), generator=g)
    whole = z.clone().requires_grad_(True)
    want = F.cross_entropy(whole, target, reduction="none")
    want.sum().backward()
    here = slice(64 * rank, 64 * (rank + 1))
    loss, grad = sharded_loss(z[:, here], target, 64 * rank)
    scale = want.abs().max()
    worst = torch.maximum(worst, torch.stack([(loss - want).abs().max() / scale, (grad - whole.grad[:, here]).abs().max()]).detach())
dist.all_reduce(worst, op=dist.ReduceOp.MAX)
if rank == 0:
    print(f"{t} processes, 20 seeds: relative loss error {worst[0]:.1e}, gradient error {worst[1]:.1e}")
assert worst.max() < 1e-13
dist.destroy_process_group()
