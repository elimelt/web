"""A diffusion model without training: the best guess, and the walk."""
import numpy as np


def best_guess(noisy, sigma, data):
    """For each noisy point, the average of the data points,
    each weighted by how likely it is to be the origin."""
    gap = noisy[:, None] - data
    d2 = (gap**2).sum(-1)
    d2 -= d2.min(1, keepdims=True)
    weight = np.exp(-d2 / (2 * sigma**2))
    return weight @ data / weight.sum(1, keepdims=True)


def walk(guess, sigmas, n, rng, fresh=0.0):
    """Start in pure noise. Go towards the guess, ask again."""
    x = sigmas[0] * rng.standard_normal((n, 2))
    for now, then in zip(sigmas, [*sigmas[1:], 0.0]):
        clean = guess(x, now)
        # fresh=0 is DDIM. fresh=1 is DDPM: some of the noise
        # that should be left is thrown away and drawn anew.
        new = fresh * then * np.sqrt(1 - (then / now) ** 2)
        old = np.sqrt(then**2 - new**2)
        x = clean + old / now * (x - clean)
        x = x + new * rng.standard_normal((n, 2))
    return x


if __name__ == "__main__":
    rng = np.random.default_rng(0)
    corner = 2 * np.pi * np.arange(8) / 8
    ring = 1.41 * np.c_[np.cos(corner), np.sin(corner)]
    data = np.repeat(ring, 25, 0) + 0.07 * rng.standard_normal((200, 2))
    sigmas = np.geomspace(80, 0.01, 50)
    print(walk(lambda x, s: best_guess(x, s, data), sigmas, 5, rng))
