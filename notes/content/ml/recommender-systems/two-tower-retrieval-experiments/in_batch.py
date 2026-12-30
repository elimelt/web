"""The in-batch softmax loss of the note, in PyTorch."""
import torch
import torch.nn.functional as F


def in_batch_loss(users, items, item_ids, log_p):
    # Row r of both is the same like.
    scores = users @ items.T
    # The correction of Yi et al.
    scores = scores - log_p[item_ids]
    # Two rows can hold the same item.
    # One is no negative for the other.
    same = item_ids[:, None] == item_ids[None, :]
    same.fill_diagonal_(False)
    scores = scores.masked_fill(same, -torch.inf)
    # Row r should pick column r.
    target = torch.arange(len(users))
    return F.cross_entropy(scores, target)
