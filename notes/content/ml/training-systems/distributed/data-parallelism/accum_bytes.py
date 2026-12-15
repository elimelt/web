"""Bytes sent per optimizer step under gradient accumulation, with and
without DDP.no_sync(), on 4 gloo processes.

For k = 1, 2, 4, 8 microbatches per optimizer step, each rank runs k
forward/backward passes of ddp_common.Stack with 2 blocks (4.47 M parameters)
and then one SGD step. With --no-sync style, the first k-1 passes run inside
ddp.no_sync(). The script records the bytes each rank wrote during the step
(wchar), the number of bucket AllReduces (a counting comm hook equivalent to
the default), and checks that the two styles produce the same gradient.

Run (from notes/; counts only, so no lock is needed):
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 \
    content/ml/training-systems/distributed/data-parallelism/accum_bytes.py --out <file>
"""

import argparse
import contextlib
import json
import os
import sys

import torch
import torch.distributed as dist
import torch.nn.functional as F
from torch.nn.parallel import DistributedDataParallel as DDP

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ddp_common import Stack, wchar  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
args = p.parse_args()
dist.init_process_group("gloo")
rank, world = dist.get_rank(), dist.get_world_size()
calls = [0]


def counting_hook(state, bucket):
    calls[0] += 1
    buf = bucket.buffer().div_(world)
    return dist.all_reduce(buf, async_op=True).get_future().then(lambda f: f.value()[0])


rows = []
for k in (1, 2, 4, 8):
    grads = {}
    for style in ("sync_every", "no_sync"):
        torch.manual_seed(0)
        model = Stack(n_blocks=2)
        psi = sum(q.numel() for q in model.parameters())
        net = DDP(model)
        net.register_comm_hook(None, counting_hook)
        g = torch.Generator().manual_seed(rank)
        xs = [torch.randn(32, 512, generator=g) for _ in range(k)]
        ys = [torch.randn(32, 512, generator=g) for _ in range(k)]
        # one untimed step so the buckets are rebuilt before counting
        F.mse_loss(net(xs[0]), ys[0]).backward()
        net.zero_grad(set_to_none=True)
        dist.barrier()
        calls[0] = 0
        w0 = wchar()
        for i in range(k):
            ctx = net.no_sync() if (style == "no_sync" and i < k - 1) else contextlib.nullcontext()
            with ctx:
                (F.mse_loss(net(xs[i]), ys[i]) / k).backward()
        w1 = wchar()
        grads[style] = torch.cat([q.grad.reshape(-1) for q in model.parameters()])
        sent = torch.tensor([float(w1 - w0)])
        allsent = [torch.zeros(1) for _ in range(world)]
        dist.all_gather(allsent, sent)
        rows.append(
            {
                "k": k,
                "style": style,
                "allreduce_calls": calls[0],
                "bytes_per_rank": [int(t.item()) for t in allsent],
                "grad_bytes": psi * 4,
            }
        )
    d = ((grads["no_sync"] - grads["sync_every"]).norm() / grads["sync_every"].norm()).item()
    rows.append({"k": k, "style": "rel_diff_no_sync_vs_sync_every", "value": d})

if rank == 0:
    with open(args.out, "w") as f:
        json.dump(rows, f, indent=1)
    for r in rows:
        print(r)
dist.destroy_process_group()
