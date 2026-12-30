"""The figure's table again, with a cross for every pair and not only for the exception.

Without a penalty the crosses take a share of everything. With an L1 penalty (a proximal
step after each gradient step) only the exception keeps its weight. About a minute.
"""
import torch

from joint_or_apart import HEALTH, MUSIC, UNSEEN, Deep, data, shown

STEP = 0.03


def fit(penalty, steps=6000):
    weights, deep = torch.zeros(8, 8, requires_grad=True), Deep()
    for_deep = torch.optim.Adam(deep.parameters(), lr=STEP)
    for_weights = torch.optim.Adam([weights], lr=STEP)
    for _ in range(steps):
        error = (shown * (weights + deep() - data) ** 2).sum()
        for_deep.zero_grad()
        for_weights.zero_grad()
        error.backward()
        for_deep.step()
        if penalty:
            with torch.no_grad():
                moved = weights - STEP * weights.grad
                weights.copy_(moved.sign() * (moved.abs() - STEP * penalty).clamp(min=0))
        else:
            for_weights.step()
    return weights.detach(), deep().detach()


if __name__ == "__main__":
    for penalty in (0, 0.05):
        for seed in range(5):
            torch.manual_seed(seed)
            weights, scores = fit(penalty)
            off = (shown * (weights + scores - data).abs()).max()
            print(f"penalty {penalty}, seed {seed}: {(weights.abs() > 1e-3).sum()} crosses in use, Health x Music"
                  f" {weights[HEALTH, MUSIC]:.2f}, worst error {off:.2f}, never shown {(weights + scores)[UNSEEN]:.2f}")
