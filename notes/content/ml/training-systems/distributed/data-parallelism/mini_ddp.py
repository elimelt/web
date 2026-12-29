import torch
import torch.distributed as dist
from torch.nn.functional import cross_entropy


def sync(model, n):
    for p in model.parameters():
        # Add up this gradient over all n GPUs.
        dist.all_reduce(p.grad)
        p.grad /= n


def step(model, x, y, opt):
    # x and y are this GPU's share of the batch.
    n = dist.get_world_size()
    loss = cross_entropy(model(x), y)
    loss.backward()
    sync(model, n)
    opt.step()
    opt.zero_grad()


def step_fixed(model, x, y, opt):
    count = torch.tensor(float(len(y)), device=y.device)
    dist.all_reduce(count)
    total = cross_entropy(model(x), y, reduction="sum")
    (total / count).backward()
    # Already divided, so only add up.
    sync(model, 1)
    opt.step()
    opt.zero_grad()
