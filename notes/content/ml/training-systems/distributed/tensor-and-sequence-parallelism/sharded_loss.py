import torch
from torch.distributed import ReduceOp, all_reduce


def sharded_loss(z, target, first):
    # z: a row per token, a column per word,
    # for this GPU's words, from `first` on.
    top = z.max(-1).values
    all_reduce(top, op=ReduceOp.MAX)
    e = (z - top[:, None]).exp()
    total = e.sum(-1)
    all_reduce(total)

    # One GPU has the right word's logit.
    at = target - first
    mine = (at >= 0) & (at < z.shape[-1])
    score = torch.zeros_like(top)
    score[mine] = z[mine, at[mine]] - top[mine]
    all_reduce(score)
    loss = total.log() - score

    # The gradient in z: no message.
    grad = e / total[:, None]
    grad[mine, at[mine]] -= 1
    return loss, grad
