import torch
from torch.nn.functional import logsigmoid


class Adapted(torch.nn.Module):
    on = True

    def __init__(self, W, rank, alpha=8):
        super().__init__()
        out, into = W.shape
        self.W = W.requires_grad_(False)
        A = torch.randn(rank, into) / into**0.5
        self.A = torch.nn.Parameter(A)
        B = torch.zeros(out, rank)
        self.B = torch.nn.Parameter(B)
        self.scale = alpha / rank

    def forward(self, x):
        y = x @ self.W.T
        if Adapted.on:
            y = y + self.scale * x @ self.A.T @ self.B.T
        return y


def dpo_loss(log_prob, good, bad, beta):
    margin = log_prob(good) - log_prob(bad)
    Adapted.on = False
    with torch.no_grad():
        start = log_prob(good) - log_prob(bad)
    Adapted.on = True
    return -logsigmoid(beta * (margin - start)).mean()
