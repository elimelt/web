"""Records DDP backward passes: when each gradient is ready and when each
bucket's AllReduce starts and finishes, for several bucket sizes.

One launch = 4 processes (gloo, one thread each) training ddp_common.Stack
(25.2 M parameters, 97.2 MiB of float32 gradients) on random data with SGD.
To keep interference from other jobs on the shared VM from favouring one
configuration, a launch interleaves every configuration step by step: one
nn.Module is wrapped by one DDP instance per bucket size, and each round runs
one step of every configuration in an order shuffled per round (the same on
all ranks). A DDP instance whose forward did not run ignores the gradient
hooks (reducer.cpp autograd_hook returns while expect_autograd_hooks_ is
false), so only the active instance reduces.

Configurations:
  local          the bare module: no DDP, no communication
  comm           only the AllReduce of one flat buffer of the model's size
  default        DDP(bucket_cap_mb=None)
  default-last   the same with DDP_SET_LAST_BUCKET_CAP=1 set while its
                 buckets are rebuilt (reducer.cpp reads it in rebuild_buckets)
  0.25 1 5 25 100  DDP(bucket_cap_mb=x)

Per rank, configuration and step it records the time each parameter's
gradient is accumulated (post-accumulate-grad hooks), each bucket's index,
parameters, launch and completion times (a comm hook equivalent to the
default: divide by world size, all_reduce), the start of forward, start and
end of loss.backward() (DDP waits for every bucket inside backward), the end
of optimizer.step(), the bytes written (wchar), the process CPU time and the
1-minute load average.

Run (from notes/):
  OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 -m torch.distributed.run \
    --nproc_per_node 4 content/ml/training-systems/distributed/data-parallelism/bucket_timing.py \
    --seed 1 --out content/ml/training-systems/distributed/data-parallelism/runs/timing-s1.json
"""

import argparse
import json
import os
import random
import sys
import time

import torch
import torch.distributed as dist
import torch.nn.functional as F
from torch.nn.parallel import DistributedDataParallel as DDP

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ddp_common import Stack, env_info, now, param_names, wchar  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--seed", type=int, default=1)
p.add_argument("--tokens", type=int, default=128)
p.add_argument("--warmup", type=int, default=2)
p.add_argument("--rounds", type=int, default=12)
p.add_argument("--out", required=True)
args = p.parse_args()
CONFIGS = ["local", "comm", "default", "default-last", "0.25", "1", "5", "25", "100"]

dist.init_process_group("gloo")
rank, world = dist.get_rank(), dist.get_world_size()
torch.manual_seed(args.seed)
model = Stack()
names = param_names(model)
params = list(model.parameters())
sizes = [q.numel() * q.element_size() for q in params]
index_of = {id(q): i for i, q in enumerate(params)}
g = torch.Generator().manual_seed(1000 * args.seed + rank)  # each rank its own data
xs = [torch.randn(args.tokens, 512, generator=g) for _ in range(4)]
ys = [torch.randn(args.tokens, 512, generator=g) for _ in range(4)]
rec = {"ready": None, "buckets": None}


def ready_hook_for(i):
    def hook(_p):
        if rec["ready"] is not None:
            rec["ready"][i] = now()

    return hook


for i, prm in enumerate(params):
    prm.register_post_accumulate_grad_hook(ready_hook_for(i))


def timing_hook(state, bucket):
    launch = now()
    buf = bucket.buffer()
    entry = {"index": bucket.index(), "params": [index_of[id(q)] for q in bucket.parameters()], "launch": launch}
    rec["buckets"].append(entry)
    buf.div_(world)
    fut = dist.all_reduce(buf, async_op=True).get_future()

    def done(f):
        entry["finish"] = now()
        return f.value()[0]

    return fut.then(done)


nets = {}
for c in CONFIGS:
    if c in ("local", "comm"):
        continue
    cap = None if c.startswith("default") else float(c)
    nets[c] = DDP(model, bucket_cap_mb=cap)
    nets[c].register_comm_hook(None, timing_hook)
opt = torch.optim.SGD(model.parameters(), lr=1e-4)
flat = torch.zeros(sum(q.numel() for q in params))
count = {c: 0 for c in CONFIGS}
records = {c: [] for c in CONFIGS}


def one_step(c):
    it = count[c]
    count[c] += 1
    rec["ready"] = [None] * len(params)
    rec["buckets"] = []
    x, y = xs[it % 4], ys[it % 4]
    if c == "default-last" and it == 1:  # buckets are rebuilt at the start of the 2nd forward
        os.environ["DDP_SET_LAST_BUCKET_CAP"] = "1"
    dist.barrier()
    load = os.getloadavg()[0]
    cpu0 = time.process_time()
    w0 = wchar()
    t0 = now()
    if c == "comm":
        tb0 = now()
        dist.all_reduce(flat)
        tb1 = t_end = now()
    else:
        net = model if c == "local" else nets[c]
        loss = F.mse_loss(net(x), y)
        tb0 = now()
        loss.backward()
        tb1 = now()
        opt.step()
        opt.zero_grad(set_to_none=True)
        t_end = now()
    w1 = wchar()
    cpu1 = time.process_time()
    os.environ.pop("DDP_SET_LAST_BUCKET_CAP", None)
    records[c].append(
        {
            "iter": it,
            "t0": t0,
            "bwd0": tb0,
            "bwd1": tb1,
            "end": t_end,
            "ready": rec["ready"] if c != "comm" else [],
            "buckets": sorted(rec["buckets"], key=lambda b: b["index"]),
            "wchar": w1 - w0,
            "cpu": cpu1 - cpu0,
            "load1": load,
        }
    )


rng = random.Random(args.seed)  # same shuffle on every rank
for rnd in range(1 + args.warmup + args.rounds):
    order = CONFIGS[:]
    rng.shuffle(order)
    for c in order:
        one_step(c)

out = {
    "seed": args.seed,
    "rank": rank,
    "world": world,
    "tokens": args.tokens,
    "warmup": args.warmup,
    "configs": CONFIGS,
    "names": names,
    "bytes": sizes,
    "env": env_info(),
    "records": records,
}
os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
with open(args.out.replace(".json", f".r{rank}.json"), "w") as f:
    json.dump(out, f)
dist.barrier()
dist.destroy_process_group()
