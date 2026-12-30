"""Does DDP build the shrinking messages of the note's figure when it is given
bucket_cap_mb_list? Prints the bucket sizes seen by a communication hook in the
first three steps of the 25.5 M-parameter stack. Counts only.

Run (from notes/):
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 2 \
    content/ml/training-systems/distributed/data-parallelism/bucket_list_check.py
"""

import os
import sys

import torch
import torch.distributed as dist
from torch.nn.parallel import DistributedDataParallel as DDP

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ddp_common import D_MODEL, Stack  # noqa: E402

dist.init_process_group("gloo")
for caps in ({}, {"bucket_cap_mb_list": [37, 28, 16, 12, 5]}):
    seen = []

    def hook(state, bucket):
        buf = bucket.buffer().div_(dist.get_world_size())
        seen.append(buf.numel() * 4 / 2**20)
        return dist.all_reduce(buf, async_op=True).get_future().then(lambda f: f.value()[0])

    net = DDP(Stack(), **caps)
    net.register_comm_hook(None, hook)
    for step in range(3):
        seen.clear()
        net(torch.randn(4, D_MODEL)).square().mean().backward()
        if dist.get_rank() == 0:
            print(caps, "step", step, [round(s, 2) for s in seen], flush=True)
    dist.barrier()
dist.destroy_process_group()
