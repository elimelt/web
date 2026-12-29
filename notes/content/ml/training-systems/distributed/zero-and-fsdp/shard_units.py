import torch
import torch.distributed.fsdp as fsdp


def shard(model, mesh):
    for block in model.blocks:
        fsdp.fully_shard(block, mesh=mesh)
    emb, head = model.emb, model.head
    # Backward doesn't read the embedding.
    fsdp.fully_shard(emb, mesh=mesh)
    emb.set_unshard_in_backward(False)
    # Backward starts at the head: keep it.
    fsdp.fully_shard(head, mesh=mesh,
        reshard_after_forward=False)
    # What is left: one small LayerNorm.
    fsdp.fully_shard(model, mesh=mesh)
    # Only now, so that it sees the shards.
    params = model.parameters()
    return torch.optim.AdamW(params)
