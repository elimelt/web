"""Activation checkpointing modes applied per Llama block."""
import functools

import torch
from torch.utils.checkpoint import CheckpointPolicy, checkpoint, create_selective_checkpoint_contexts

SDPA_OPS = {torch.ops.aten._scaled_dot_product_flash_attention_for_cpu.default,
            torch.ops.aten._scaled_dot_product_flash_attention.default,
            torch.ops.aten._scaled_dot_product_efficient_attention.default}
MM_OPS = {torch.ops.aten.mm.default, torch.ops.aten.addmm.default}


def policy_all_mm(ctx, func, *args, **kwargs):
    """Save the output of every matmul and of attention; recompute the rest."""
    if func in MM_OPS or func in SDPA_OPS:
        return CheckpointPolicy.MUST_SAVE
    return CheckpointPolicy.PREFER_RECOMPUTE


def make_policy_alt_mm():
    """TorchTitan's former eager per-op policy: as above, but every second
    matmul of a layer is recomputed (torchtitan/experiments/graph_trainer/
    memory_policy.py, _make_eager_memory_policy)."""
    count = {"forward": 0, "recompute": 0}

    def policy(ctx, func, *args, **kwargs):
        mode = "recompute" if ctx.is_recompute else "forward"
        if func in MM_OPS:
            count[mode] += 1
            if count[mode] % 2 == 0:
                return CheckpointPolicy.PREFER_RECOMPUTE
            return CheckpointPolicy.MUST_SAVE
        if func in SDPA_OPS:
            return CheckpointPolicy.MUST_SAVE
        return CheckpointPolicy.PREFER_RECOMPUTE

    return policy


def block_fn(mode):
    """Returns a function (blk, x, cos, sin) -> y for LlamaModel.block_fn, or None."""
    if mode == "none":
        return None
    if mode == "full":
        return lambda blk, *a: checkpoint(blk, *a, use_reentrant=False)
    if mode == "selective":
        ctx = functools.partial(create_selective_checkpoint_contexts, policy_all_mm)
        return lambda blk, *a: checkpoint(blk, *a, use_reentrant=False, context_fn=ctx)
    if mode == "selective-alt":
        # A fresh counter per block call, so the alternation restarts at every layer.
        def f(blk, *a):
            pol = make_policy_alt_mm()
            ctx = functools.partial(create_selective_checkpoint_contexts, pol)
            return checkpoint(blk, *a, use_reentrant=False, context_fn=ctx)
        return f
    raise ValueError(mode)
