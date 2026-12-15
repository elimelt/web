"""Short DDP training runs under different communication hooks, on 4 gloo
processes: loss, bytes sent per step, and (for the uncompressed run) the
simple gradient noise scale of McCandlish et al. (2018), Appendix A.1.

Model: a byte-level decoder (2 pre-LayerNorm transformer layers, width 128,
4 heads, MLP 512, context 64; 0.47 M parameters) trained with Adam (lr 1e-3)
on the Markdown files of this site at commit dc2da9f (read with git, so the
corpus does not change as notes are added). Each rank draws 16 sequences per
step from its own generator; 400 steps; held-out loss on the last 5% of the
corpus.

Hooks:
  allreduce   divide by world size, all_reduce (the default's arithmetic),
              and record |g_local|^2 before and |g_global|^2 after
  fp16, bf16  torch.distributed.algorithms.ddp_comm_hooks.default_hooks
  psgd1, psgd4  powerSGD_hook with matrix_approximation_rank 1 or 4,
              start_powerSGD_iter 20, error feedback and warm start on
  psgd1_noef  rank 1 without error feedback and without warm start

Run (from notes/):
  OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 -m torch.distributed.run \
    --nproc_per_node 4 content/ml/training-systems/distributed/data-parallelism/compress_train.py \
    --hook psgd1 --seed 1 --out <file>
"""

import argparse
import json
import os
import subprocess
import sys

import torch
import torch.distributed as dist
import torch.nn as nn
import torch.nn.functional as F
from torch.distributed.algorithms.ddp_comm_hooks import default_hooks
from torch.distributed.algorithms.ddp_comm_hooks import powerSGD_hook as psgd
from torch.nn.parallel import DistributedDataParallel as DDP

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ddp_common import env_info, wchar  # noqa: E402

COMMIT = "dc2da9f"
p = argparse.ArgumentParser()
p.add_argument("--hook", default="allreduce")
p.add_argument("--seed", type=int, default=1)
p.add_argument("--steps", type=int, default=400)
p.add_argument("--batch", type=int, default=16)
p.add_argument("--bucket-cap", type=float, default=64.0, help="bucket_cap_mb; 0 means the default (None)")
p.add_argument("--out", required=True)
args = p.parse_args()
CTX = 64


def corpus():
    here = os.path.dirname(os.path.abspath(__file__))
    top = subprocess.check_output(["git", "rev-parse", "--show-toplevel"], cwd=here, text=True).strip()
    files = subprocess.check_output(
        ["git", "ls-tree", "-r", "--name-only", COMMIT, "notes/content"], cwd=top, text=True
    ).split()
    parts = []
    for f in sorted(files):
        if (f.endswith(".md") or f.endswith(".mdx")) and "/templates/" not in f:
            parts.append(subprocess.check_output(["git", "show", f"{COMMIT}:{f}"], cwd=top))
    return torch.frombuffer(bytearray(b"\n".join(parts)), dtype=torch.uint8).long()


class GPT(nn.Module):
    def __init__(self, d=128, layers=2, heads=4):
        super().__init__()
        self.tok = nn.Embedding(256, d)
        self.pos = nn.Embedding(CTX, d)
        self.blocks = nn.ModuleList(
            nn.TransformerEncoderLayer(d, heads, 4 * d, dropout=0.0, batch_first=True, norm_first=True)
            for _ in range(layers)
        )
        self.ln = nn.LayerNorm(d)
        self.head = nn.Linear(d, 256)
        self.register_buffer("mask", nn.Transformer.generate_square_subsequent_mask(CTX), persistent=False)

    def forward(self, idx):
        x = self.tok(idx) + self.pos(torch.arange(idx.shape[1]))
        for b in self.blocks:
            x = b(x, src_mask=self.mask, is_causal=True)
        return self.head(self.ln(x))


dist.init_process_group("gloo")
rank, world = dist.get_rank(), dist.get_world_size()
data = corpus()
split = int(len(data) * 0.95)
train, held = data[:split], data[split:]
torch.manual_seed(args.seed)
model = GPT()
# One bucket: powerSGD_hook waits on its P and Q AllReduces inside future
# callbacks, which run on gloo's worker threads (2 by default); with two
# buckets in flight both threads can block and the job hangs (seen with
# torch 2.15.0 on gloo). A single bucket keeps one callback chain at a time.
net = DDP(model, forward_sync_buffers=False, bucket_cap_mb=args.bucket_cap or None)
nsq = {"local": 0.0, "global": 0.0}


def measuring_allreduce(state, bucket):
    buf = bucket.buffer()
    nsq["local"] += float(buf.double().pow(2).sum())
    buf.div_(world)

    def done(f):
        out = f.value()[0]
        nsq["global"] += float(out.double().pow(2).sum())
        return out

    return dist.all_reduce(buf, async_op=True).get_future().then(done)


state = None
if args.hook == "allreduce":
    net.register_comm_hook(None, measuring_allreduce)
elif args.hook == "fp16":
    net.register_comm_hook(None, default_hooks.fp16_compress_hook)
elif args.hook == "bf16":
    net.register_comm_hook(None, default_hooks.bf16_compress_hook)
elif args.hook.startswith("psgd"):
    r = 4 if args.hook == "psgd4" else 1
    ef = args.hook != "psgd1_noef"
    state = psgd.PowerSGDState(
        process_group=None,
        matrix_approximation_rank=r,
        start_powerSGD_iter=20,
        use_error_feedback=ef,
        warm_start=ef,
        random_seed=args.seed,
    )
    net.register_comm_hook(state, psgd.powerSGD_hook)
else:
    raise SystemExit("unknown hook")
opt = torch.optim.Adam(model.parameters(), lr=1e-3)
gen = torch.Generator().manual_seed(1000 * args.seed + rank)


def batch(src, g, n):
    ix = torch.randint(0, len(src) - CTX - 1, (n,), generator=g)
    x = torch.stack([src[i : i + CTX] for i in ix])
    y = torch.stack([src[i + 1 : i + CTX + 1] for i in ix])
    return x, y


log = []
for step in range(args.steps):
    x, y = batch(train, gen, args.batch)
    nsq["local"] = nsq["global"] = 0.0
    w0 = wchar()
    loss = F.cross_entropy(net(x).reshape(-1, 256), y.reshape(-1))
    loss.backward()
    w1 = wchar()
    opt.step()
    opt.zero_grad(set_to_none=True)
    stats = torch.tensor([loss.item(), float(w1 - w0), nsq["local"], nsq["global"]], dtype=torch.float64)
    dist.all_reduce(stats)
    stats /= world
    log.append(
        {
            "loss": stats[0].item(),
            "bytes": stats[1].item(),
            "g_local_sq": stats[2].item(),
            "g_global_sq": stats[3].item(),
        }
    )

# held-out loss, same 32 batches for every run
model.eval()
hg = torch.Generator().manual_seed(12345)
with torch.no_grad():
    hl = sum(
        F.cross_entropy(model(xb).reshape(-1, 256), yb.reshape(-1)).item()
        for xb, yb in (batch(held, hg, 32) for _ in range(32))
    ) / 32
out = {
    "hook": args.hook,
    "seed": args.seed,
    "world": world,
    "params": sum(q.numel() for q in model.parameters()),
    "tokens_per_rank": args.batch * CTX,
    "corpus_bytes": len(data),
    "held_out_loss": hl,
    "log": log,
    "env": env_info(),
}
if rank == 0:
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(out, f)
dist.destroy_process_group()
