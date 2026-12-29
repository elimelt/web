import torch
from torch.distributed import ReduceOp, all_reduce


def sharded_loss(z, target, first):
    # z: this GPU's columns of the logits, one row a token.
    # Its columns are the words from `first` on.
    top = z.max(-1).values
    all_reduce(top, op=ReduceOp.MAX)
    e = (z - top[:, None]).exp()
    total = e.sum(-1)
    all_reduce(total)

    # Only the GPU that owns the right word knows its logit.
    at = target - first
    mine = (at >= 0) & (at < z.shape[-1])
    score = torch.zeros_like(top)
    score[mine] = z[mine, at[mine]] - top[mine]
    all_reduce(score)
    loss = total.log() - score

    # The gradient of the loss in z needs no message.
    grad = e / total[:, None]
    grad[mine, at[mine]] -= 1
    return loss, grad
