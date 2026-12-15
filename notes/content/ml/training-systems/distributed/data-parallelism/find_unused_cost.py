"""Cost of find_unused_parameters=True: the per-iteration traversal of the
autograd graph that Reducer::search_unused_parameters runs from the forward
outputs (called from DDP's forward), and the extra AllReduce of the int32
used-parameter map.

One process group of 4 gloo ranks; ddp_common.Stack narrowed to width 64
(hidden 256) with 12, 48 and 192 blocks on 8 tokens per rank, so the
traversal is not hidden by matrix work or by communication.
For each depth, the forward time of DDP(find_unused_parameters=False) and
True is measured alternately, 30 times after 5 warm-up steps each; the
script also counts the autograd nodes reachable from the output (what the
search visits) and the bytes sent per step.

Run (from notes/):
  OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 -m torch.distributed.run \
    --nproc_per_node 4 content/ml/training-systems/distributed/data-parallelism/find_unused_cost.py --out <file>
"""

import argparse
import json
import os
import statistics as st
import sys

import torch
import torch.distributed as dist
from torch.nn.parallel import DistributedDataParallel as DDP

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ddp_common import Stack, now, wchar  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
args = p.parse_args()
dist.init_process_group("gloo")
rank = dist.get_rank()


def count_nodes(t):
    seen, stack = set(), [t.grad_fn]
    while stack:
        fn = stack.pop()
        for nxt, _ in fn.next_functions:
            if nxt is not None and nxt not in seen:
                seen.add(nxt)
                stack.append(nxt)
    return len(seen)


rows = []
for blocks in (12, 48, 192):
    torch.manual_seed(0)
    model = Stack(n_blocks=blocks, d=64, ff=256)
    nets = {f: DDP(model, find_unused_parameters=f) for f in (False, True)}
    x = torch.randn(8, 64)
    times = {False: [], True: []}
    sent = {False: [], True: []}
    nodes = None
    for it in range(35):
        for f in (False, True):
            dist.barrier()
            w0 = wchar()
            t0 = now()
            out = nets[f](x)
            t1 = now()
            if nodes is None:
                nodes = count_nodes(out)
            out.pow(2).mean().backward()
            model.zero_grad(set_to_none=True)
            w1 = wchar()
            if it >= 5:
                times[f].append(t1 - t0)
                sent[f].append(w1 - w0)
    rows.append(
        {
            "blocks": blocks,
            "param_tensors": len(list(model.parameters())),
            "autograd_nodes": nodes,
            "forward_ms_median": {str(f): round(st.median(times[f]) * 1000, 3) for f in times},
            "forward_ms_p25_p75": {
                str(f): [round(st.quantiles(times[f], n=4)[0] * 1000, 3), round(st.quantiles(times[f], n=4)[2] * 1000, 3)]
                for f in times
            },
            "bytes_sent_median": {str(f): st.median(sent[f]) for f in sent},
        }
    )
    del nets, model
if rank == 0:
    with open(args.out, "w") as f:
        json.dump(rows, f, indent=1)
    for r in rows:
        print(r)
dist.destroy_process_group()
