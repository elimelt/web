"""One cross and embeddings of two numbers, trained together or apart.

The figure's 8 by 8 table with its opening exception, Health x Music, learned by gradient
descent instead of solved. Runs in a few seconds.
"""
import math

import torch
from torch import nn

HEALTH, MUSIC = 6, 2
UNSEEN = (3, 4)

angle = torch.arange(8) * 2 * math.pi / 8
data = 1.6 * torch.cos(angle[:, None] - angle[None])
data[HEALTH, MUSIC] = 1.6
shown = torch.ones(8, 8)
shown[UNSEEN] = 0


class Wide(nn.Module):
    """A weight for Health x Music, and nothing else."""

    def __init__(self):
        super().__init__()
        self.weight = nn.Parameter(torch.zeros(()))
        self.cross = torch.zeros(8, 8)
        self.cross[HEALTH, MUSIC] = 1

    def forward(self):
        return self.weight * self.cross


class Deep(nn.Module):
    """Two numbers for each kind of person and of app."""

    def __init__(self):
        super().__init__()
        self.people = nn.Parameter(torch.randn(8, 2))
        self.apps = nn.Parameter(torch.randn(8, 2))

    def forward(self):
        return self.people @ self.apps.T


def train(*parts, steps=3000):
    params = [p for part in parts for p in part.parameters()]
    optimizer = torch.optim.Adam(params, lr=0.03)
    for _ in range(steps):
        score = sum(part() for part in parts)
        error = (shown * (score - data) ** 2).sum()
        optimizer.zero_grad()
        error.backward()
        optimizer.step()


if __name__ == "__main__":
    for seed in range(5):
        torch.manual_seed(seed)
        wide, deep = Wide(), Deep()
        train(wide, deep)
        at = lambda part: part()[HEALTH, MUSIC].item()
        off = (shown * (wide() + deep() - data).abs()).max().item()
        print(f"seed {seed}, together: cross {at(wide):.2f}, embeddings {at(deep):.2f}, worst error {off:.2f};", end=" ")
        wide, deep = Wide(), Deep()
        train(wide)
        train(deep)
        print(f"apart: cross {at(wide):.2f}, embeddings {at(deep):.2f}, average {(at(wide) + at(deep)) / 2:.2f}", end="; ")
        mean = ((wide() + deep()) / 2).detach()
        wrong = lambda scores: int((shown * (scores - data).abs() > 0.1).sum())
        print(f"Music x Music {deep()[MUSIC, MUSIC].item():.2f}, average {mean[MUSIC, MUSIC]:.2f};"
              f" pairs wrong: embeddings {wrong(deep())}, average {wrong(mean)}")
