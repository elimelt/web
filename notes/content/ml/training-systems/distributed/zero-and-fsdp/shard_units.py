import torch
from torch.distributed.fsdp import fully_shard


def shard(model, mesh):
    for block in model.blocks:
        fully_shard(block, mesh=mesh)
    # The two big tables get a gather each.
    fully_shard(model.emb, mesh=mesh)
    fully_shard(model.head, mesh=mesh)
    # What is left: one small LayerNorm.
    fully_shard(model, mesh=mesh)
    # Only now, so that it sees the shards.
    return torch.optim.AdamW(model.parameters())
