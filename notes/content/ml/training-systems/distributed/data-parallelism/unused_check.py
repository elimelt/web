"""What DDP does when a layer takes no part in the forward pass and
find_unused_parameters is off. Counts and errors only, no timing.

  all   both processes skip the layer: the step finishes, the copies differ,
        and the next forward pass raises an error
  one   only process 1 skips it: process 0 waits in its backward pass

Run (from notes/), with "all" or "one":
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 2 \
    content/ml/training-systems/distributed/data-parallelism/unused_check.py all
"""

import os
import sys
import threading
import time

import torch
import torch.distributed as dist
from torch import nn
from torch.nn.parallel import DistributedDataParallel as DDP

WAIT = 12


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.a, self.b, self.c = nn.Linear(4, 4), nn.Linear(4, 4), nn.Linear(4, 1)

    def forward(self, x, skip):
        x = self.a(x)
        return self.c(x if skip else self.b(x))


dist.init_process_group("gloo")
rank = dist.get_rank()
torch.manual_seed(0)
model = DDP(Net())
opt = torch.optim.SGD(model.parameters(), lr=0.1)
torch.manual_seed(rank)
skip = sys.argv[1] == "all" or rank == 1


def train():
    for i in range(3):
        try:
            model(torch.randn(8, 4), skip).sum().backward()
            opt.step()
            opt.zero_grad()
            print(rank, "step", i, "done, sum of a.weight", model.module.a.weight.sum().item(), flush=True)
        except RuntimeError as e:
            print(rank, "step", i, str(e)[:80], flush=True)
            return


t = threading.Thread(target=train, daemon=True)
t.start()
t.join(WAIT)
print(rank, "still waiting" if t.is_alive() else "ended", flush=True)
time.sleep(1 if t.is_alive() else WAIT + 2)
os._exit(0)
