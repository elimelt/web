"""What the printed listing (mini_ddp.py) computes, against one process that
holds the whole batch. Four gloo processes, float64 unless said, no timing.

  equal      equal shares: difference of the weight update after 1 and 20 steps
  bits       1,000 Adam steps in float32 with unequal shares: are the weights of
             all four processes equal bit for bit?
  unequal    shares of 114, 130, 91 and 70: step and step_fixed
  changes    the guesses of the note: LayerNorm, BatchNorm, a contrastive loss,
             clipping before and after the average, four microbatches

Run (from notes/):
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 \
    content/ml/training-systems/distributed/data-parallelism/mini_ddp_check.py --out <file>
"""

import argparse
import json
import os
import sys

import torch
import torch.distributed as dist
import torch.distributed.nn.functional as dnnf
from torch import nn
from torch.nn.functional import cross_entropy, normalize

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mini_ddp import step, step_fixed, sync  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
args = p.parse_args()
dist.init_process_group("gloo")
rank, world = dist.get_rank(), dist.get_world_size()
torch.set_default_dtype(torch.float64)
R = {"torch": torch.__version__}


def net(kind="ln"):
    torch.manual_seed(0)
    norm = {"ln": nn.LayerNorm, "bn": nn.BatchNorm1d}[kind]
    return nn.Sequential(nn.Linear(16, 64), norm(64), nn.ReLU(), nn.Linear(64, 10))


def data(sizes, seed=1):
    """The whole batch, and the slice of it that belongs to this process.
    Inputs grow along the batch, so the shares differ from each other."""
    torch.manual_seed(seed)
    n = sum(sizes)
    x = torch.randn(n, 16) * torch.linspace(0.5, 2, n)[:, None]
    y = torch.randint(0, 10, (n,))
    lo = sum(sizes[:rank])
    return x, y, slice(lo, lo + sizes[rank])


def flat(ts):
    return torch.cat([t.detach().reshape(-1) for t in ts])


def rel(a, b):
    return ((a - b).norm() / b.norm()).item()


def compare(fn, sizes, steps=1):
    x, y, mine = data(sizes)
    many, one = net(), net()
    start = flat(one.parameters())
    o1, o2 = (torch.optim.SGD(m.parameters(), lr=0.1) for m in (many, one))
    for _ in range(steps):
        fn(many, x[mine], y[mine], o1)
        cross_entropy(one(x), y).backward()
        o2.step()
        o2.zero_grad()
    return rel(flat(many.parameters()) - start, flat(one.parameters()) - start)


EQUAL, UNEQUAL = [32] * 4, [114, 130, 91, 70]
R["equal"] = {s: compare(step, EQUAL, s) for s in (1, 20)}
R["unequal"] = {"step": compare(step, UNEQUAL), "step_fixed": compare(step_fixed, UNEQUAL)}

# Bit for bit after 1,000 steps -------------------------------------------------
torch.set_default_dtype(torch.float32)
m = net()
opt = torch.optim.Adam(m.parameters(), lr=1e-3)
gen = torch.Generator().manual_seed(rank)
for _ in range(1000):
    k = UNEQUAL[rank]
    step_fixed(m, torch.randn(k, 16, generator=gen), torch.randint(0, 10, (k,), generator=gen), opt)
w = flat(m.parameters())
every = [torch.empty_like(w) for _ in range(world)]
dist.all_gather(every, w)
R["bits_equal_after_1000_steps"] = all(torch.equal(e, every[0]) for e in every)
R["weights_moved"] = rel(w, flat(net().parameters()))
torch.set_default_dtype(torch.float64)


# The guesses ------------------------------------------------------------------
def averaged(model, loss):
    loss.backward()
    sync(model, world)
    return flat(q.grad for q in model.parameters())


def grads(model, loss):
    return flat(torch.autograd.grad(loss, list(model.parameters())))


x, y, mine = data(EQUAL)
C = {}
for kind in ("ln", "bn"):
    a, b = net(kind), net(kind)
    C[kind] = rel(averaged(a, cross_entropy(a(x[mine]), y[mine])), grads(b, cross_entropy(b(x), y)))


def contrastive(a, b):
    """CLIP's loss: each row must pick its own partner out of the batch."""
    logits = normalize(a, dim=1) @ normalize(b, dim=1).T / 0.1
    t = torch.arange(len(a))
    return (cross_entropy(logits, t) + cross_entropy(logits.T, t)) / 2


torch.manual_seed(5)
other = x + 0.5 * torch.randn_like(x)
a, b = net(), net()
ref = grads(b, contrastive(b(x), b(other)))
C["contrastive"] = rel(averaged(a, contrastive(a(x[mine]), a(other[mine]))), ref)
a = net()
ga, gb = (torch.cat(dnnf.all_gather(a(v[mine]))) for v in (x, other))
C["contrastive_gathered"] = rel(averaged(a, contrastive(ga, gb)), ref)


def clip(v, c):
    return v * min(1.0, c / v.norm().item())


b = net()
whole = grads(b, cross_entropy(b(x), y))
c = 0.8 * whole.norm().item()
own = grads(b, cross_entropy(b(x[mine]), y[mine]))
norms = [torch.zeros(()) for _ in range(world)]
dist.all_gather(norms, own.norm())
C["clip_threshold"], C["norm_of_average"], C["norms"] = c, whole.norm().item(), [float(v) for v in norms]
before = clip(own, c)
dist.all_reduce(before)
C["clip_then_average"] = rel(before / world, clip(whole, c))
mean = own.clone()
dist.all_reduce(mean)
C["average_then_clip"] = rel(clip(mean / world, c), clip(whole, c))

# Four microbatches of unequal size on every process, one sync at the end.
x, y, mine = data(UNEQUAL)
xs, ys = x[mine], y[mine]
b = net()
whole = grads(b, cross_entropy(b(x), y))
cuts = [0, 10, 30, 60, len(ys)]
for name in ("microbatches_by_total", "microbatches_each_averaged"):
    a = net()
    for i, j in zip(cuts, cuts[1:]):
        if name == "microbatches_by_total":
            loss = cross_entropy(a(xs[i:j]), ys[i:j], reduction="sum") / len(y)
        else:
            loss = cross_entropy(a(xs[i:j]), ys[i:j]) / 4 / world
        loss.backward()
    sync(a, 1)
    C[name] = rel(flat(q.grad for q in a.parameters()), whole)
R["changes"] = C

if rank == 0:
    with open(args.out, "w") as f:
        json.dump(R, f, indent=1)
    print(json.dumps(R, indent=1))
dist.destroy_process_group()
