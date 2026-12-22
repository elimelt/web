"""Numerical checks of when DDP's averaged gradient equals the large-batch
gradient, on 4 gloo processes.

Each rank also computes the single-process reference itself (the same model
on the concatenation of all four ranks' data), so every comparison is between
two gradients of one set of weights.

  1. exact      MLP with LayerNorm, float32 and float64: DDP vs reference.
  2. batchnorm  BatchNorm1d with per-replica statistics vs the reference, and
                with statistics summed across ranks through a differentiable
                all_reduce (what SyncBatchNorm computes; nn.SyncBatchNorm itself
                only accepts GPU or XPU tensors). Also the running mean that
                DDP's buffer broadcast leaves on every rank.
  3. dropout    fraction of equal dropout-mask entries on rank 0 and rank 1
                when every rank seeds its generator identically, and when the
                seed includes the rank.
  4. lossnorm   token-level cross-entropy on sequences of different lengths:
                per-rank mean loss (DDP then averages the ranks) vs the global
                token mean; and k-step gradient accumulation with per-microbatch
                means. Relative L2 error of the gradient, several seeds.
  5. sampler    DistributedSampler padding and the effect of set_epoch.

Run (from notes/; no timing, so no lock is needed):
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 \
    content/ml/training-systems/distributed/data-parallelism/equivalence.py --out <file>
"""

import argparse
import copy
import json

import torch
import torch.distributed as dist
import torch.distributed.nn.functional as dnnf
import torch.nn as nn
import torch.nn.functional as F
from torch.nn.parallel import DistributedDataParallel as DDP
from torch.utils.data.distributed import DistributedSampler

p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
args = p.parse_args()
dist.init_process_group("gloo")
rank, world = dist.get_rank(), dist.get_world_size()
R = {}


def flat_grad(model):
    return torch.cat([q.grad.reshape(-1) for q in model.parameters()])


def rel(a, b):
    return ((a - b).norm() / b.norm()).item()


def gather_cat(t):
    out = [torch.empty_like(t) for _ in range(world)]
    dist.all_gather(out, t.contiguous())
    return torch.cat(out)


# 1. Exactness with LayerNorm ------------------------------------------------
def mlp(dtype, norm="ln"):
    torch.manual_seed(0)
    n = nn.LayerNorm(64) if norm == "ln" else nn.BatchNorm1d(64)
    return nn.Sequential(nn.Linear(32, 64), n, nn.GELU(), nn.Linear(64, 8)).to(dtype)


for dtype in (torch.float32, torch.float64):
    torch.manual_seed(100 + rank)
    x = torch.randn(8, 32, dtype=dtype)
    y = torch.randn(8, 8, dtype=dtype)
    X, Y = gather_cat(x), gather_cat(y)
    ref = mlp(dtype)
    F.mse_loss(ref(X), Y).backward()
    net = DDP(mlp(dtype))
    F.mse_loss(net(x), y).backward()
    err = rel(flat_grad(net.module), flat_grad(ref))
    R[f"exact_{str(dtype).split('.')[-1]}_rel_err"] = err

# 2. BatchNorm -------------------------------------------------------------------
torch.manual_seed(200 + rank)
x = torch.randn(8, 32) * (1 + rank)  # ranks see differently scaled data
x = x + rank
y = torch.randn(8, 8)
X, Y = gather_cat(x), gather_cat(y)
ref = mlp(torch.float32, "bn")
F.mse_loss(ref(X), Y).backward()
net = DDP(mlp(torch.float32, "bn"))
F.mse_loss(net(x), y).backward()
R["bn_local_stats_rel_err"] = rel(flat_grad(net.module), flat_grad(ref))
rm_after_fwd = net.module[1].running_mean.clone()
# the next forward broadcasts rank 0's buffers before computing
with torch.no_grad():
    net.eval()
    net(x[:1])
    net.train()
rm_after_sync = net.module[1].running_mean.clone()
spread_fwd = gather_cat(rm_after_fwd[None])
R["bn_running_mean_rank_spread_after_forward"] = (spread_fwd - spread_fwd[0]).abs().max().item()
spread_sync = gather_cat(rm_after_sync[None])
R["bn_running_mean_rank_spread_after_broadcast"] = (spread_sync - spread_sync[0]).abs().max().item()
R["bn_running_mean_vs_reference_rel_err"] = rel(rm_after_sync, ref[1].running_mean)


class GlobalStatsBN(nn.Module):
    """BatchNorm1d whose batch statistics come from all ranks (training mode only)."""

    def __init__(self, bn):
        super().__init__()
        self.weight, self.bias, self.eps = bn.weight, bn.bias, bn.eps

    def forward(self, x):
        n = torch.tensor([float(x.shape[0])])
        s = dnnf.all_reduce(torch.cat([x.sum(0), (x * x).sum(0)]))
        cnt = n.clone()
        dist.all_reduce(cnt)
        mean, sq = s[: x.shape[1]] / cnt, s[x.shape[1]:] / cnt
        var = sq - mean * mean
        return (x - mean) / torch.sqrt(var + self.eps) * self.weight + self.bias


m = mlp(torch.float32, "bn")
m[1] = GlobalStatsBN(m[1])
F.mse_loss(m(x), y).backward()
g = flat_grad(m)
dist.all_reduce(g)
g /= world
R["bn_global_stats_rel_err"] = rel(g, flat_grad(ref))

# 3. Dropout masks across ranks ----------------------------------------------------
masks = {}
for label, seed in (("same_seed", 7), ("rank_seed", 7 + rank)):
    torch.manual_seed(seed)
    mask = (F.dropout(torch.ones(4096), p=0.5) > 0).float()
    allm = gather_cat(mask[None])
    masks[label] = (allm[0] == allm[1]).float().mean().item()
R["dropout_equal_fraction_rank0_rank1"] = masks

# 4. Loss normalization by tokens --------------------------------------------------
V, D = 64, 32


def tiny_lm():
    torch.manual_seed(1)
    return nn.Sequential(nn.Embedding(V, D), nn.Linear(D, V))


def token_losses(model, toks, mask):
    logits = model(toks[:, :-1])
    lo = F.cross_entropy(logits.reshape(-1, V), toks[:, 1:].reshape(-1), reduction="none")
    return lo * mask[:, 1:].reshape(-1)


ln = {"ddp_naive": [], "ddp_global_count": [], "accum_naive": [], "accum_global_count": [], "tokens_per_rank": []}
for seed in range(5):
    gen = torch.Generator().manual_seed(seed * 10 + rank)
    B, Tmax = 8, 65
    # lengths from a skewed distribution: most sequences short, a few long
    lens = torch.clamp((torch.rand(B, generator=gen) ** 3 * Tmax).long() + 2, max=Tmax)
    toks = torch.randint(0, V, (B, Tmax), generator=gen)
    mask = (torch.arange(Tmax)[None, :] < lens[:, None]).float()
    n_local = mask[:, 1:].sum()
    n_all = n_local.clone()
    dist.all_reduce(n_all)
    ln["tokens_per_rank"].append(gather_cat(n_local[None]).tolist())
    T_all, M_all = gather_cat(toks), gather_cat(mask)
    ref = tiny_lm()
    lo = token_losses(ref, T_all, M_all)
    (lo.sum() / M_all[:, 1:].sum()).backward()
    gref = flat_grad(ref)
    # naive: each rank its own token mean; DDP averages over ranks
    net = DDP(tiny_lm())
    lo = token_losses(net, toks, mask)
    (lo.sum() / n_local).backward()
    ln["ddp_naive"].append(rel(flat_grad(net.module), gref))
    # corrected: sum over local tokens divided by the global count, times world (DDP divides by world)
    net = DDP(tiny_lm())
    lo = token_losses(net, toks, mask)
    (lo.sum() / n_all * world).backward()
    ln["ddp_global_count"].append(rel(flat_grad(net.module), gref))
    # gradient accumulation on one rank: 4 microbatches of 2 sequences
    lref = tiny_lm()
    lo = token_losses(lref, toks, mask)
    (lo.sum() / n_local).backward()
    g1 = flat_grad(lref)
    for label in ("accum_naive", "accum_global_count"):
        acc = tiny_lm()
        for k in range(4):
            sl = slice(2 * k, 2 * k + 2)
            lo = token_losses(acc, toks[sl], mask[sl])
            if label == "accum_naive":
                (lo.sum() / mask[sl, 1:].sum() / 4).backward()
            else:
                (lo.sum() / n_local).backward()
        ln[label].append(rel(flat_grad(acc), g1))
R["lossnorm"] = ln

# 5. DistributedSampler ---------------------------------------------------------------
ds = list(range(10))
s = DistributedSampler(ds, num_replicas=4, rank=rank, shuffle=True, seed=0)
e0 = list(s)
e1_noset = list(s)
s.set_epoch(1)
e1 = list(s)
alle0 = [None] * world
dist.all_gather_object(alle0, e0)
R["sampler"] = {
    "len_per_rank": len(s),
    "epoch0_all_ranks": alle0,
    "epoch1_without_set_epoch_equals_epoch0": e1_noset == e0,
    "epoch1_with_set_epoch_equals_epoch0": e1 == e0,
}

if rank == 0:
    with open(args.out, "w") as f:
        json.dump(R, f, indent=1)
    print(json.dumps(R, indent=1))
dist.destroy_process_group()
