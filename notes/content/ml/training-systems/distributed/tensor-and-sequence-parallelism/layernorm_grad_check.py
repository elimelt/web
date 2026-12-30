"""Who adds up LayerNorm's gradient when each process sees only some of the tokens?

  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 layernorm_grad_check.py

PyTorch's SequenceParallel leaves the gradient as a Partial (part of a sum). Prints what an
optimizer step sends and how far the new weights are from those of a single process.
"""

import torch
import torch.distributed as dist
from torch.distributed.device_mesh import init_device_mesh
from torch.distributed.tensor.debug import CommDebugMode
from torch.distributed.tensor.parallel import SequenceParallel, parallelize_module

dist.init_process_group("gloo")
rank, t = dist.get_rank(), dist.get_world_size()
mesh = init_device_mesh("cpu", (t,))
torch.set_default_dtype(torch.float64)
gen = torch.Generator().manual_seed(0)
x, w = torch.randn(32, 64, generator=gen), torch.randn(32, 64, generator=gen)
here = slice(32 // t * rank, 32 // t * (rank + 1))
for name, make in {"SGD": lambda p: torch.optim.SGD(p, lr=0.1), "AdamW": lambda p: torch.optim.AdamW(p, lr=0.1)}.items():
    one = torch.nn.LayerNorm(64)
    (one(x) * w).sum().backward()
    make(one.parameters()).step()
    split = parallelize_module(torch.nn.LayerNorm(64), mesh, SequenceParallel(sequence_dim=0))
    (split(x[here]).to_local() * w[here]).sum().backward()
    state = split.weight.grad.placements
    with CommDebugMode() as counts:
        make(split.parameters()).step()
    far = max((a.to_local() - b).abs().max().item() for a, b in zip(split.parameters(), one.parameters()))
    if rank == 0:
        print(f"{name}: gradient {state}, step sends {[(k.__name__, v) for k, v in counts.get_comm_counts().items()]}, off by {far:.0e}")
    assert state[0].is_partial() and far < 1e-12
dist.destroy_process_group()
