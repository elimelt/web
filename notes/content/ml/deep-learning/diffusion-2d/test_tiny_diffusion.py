"""python3 test_tiny_diffusion.py  (or pytest). Needs what measure_guess.py needs."""
import math

import numpy as np

import diffusion2d as d
from measure_guess import CORNERS, SIGMAS, WIDTH, endless, levels, network, weights
from tiny_diffusion import best_guess, walk


class Replay:
    """Hands out given noise in order."""

    def __init__(self, draws):
        self.draws = iter(draws)

    def standard_normal(self, shape):
        return next(self.draws).reshape(shape)


def test_walk_is_the_papers_update():
    """walk() on this note's scale against diffusion2d.sample() on DDPM's, eta 0 and 1."""
    rng = np.random.default_rng(1)
    params = weights("eight")
    for k in (2, 5, 20):
        start, noise = rng.standard_normal((50, 2)), rng.standard_normal((k, 50, 2))
        for eta in (0.0, 1.0):
            theirs = d.sample(params, 50, k, eta, 0, x_init=start, noises=noise)
            first = start * math.sqrt(1 + SIGMAS[999] ** 2) / SIGMAS[999]
            ours = walk(network(params), levels(k), 50, Replay([first, *noise]), eta)
            np.testing.assert_allclose(ours, theirs, atol=1e-8)


def test_endless_is_the_average_of_very_many_points():
    rng = np.random.default_rng(2)
    many = CORNERS[rng.integers(8, size=200_000)] + WIDTH * rng.standard_normal((200_000, 2))
    x = rng.standard_normal((20, 2)) * 1.5
    for sigma in (0.3, 1.0, 5.0):
        np.testing.assert_allclose(endless(CORNERS, WIDTH)(x, sigma), best_guess(x, sigma, many), atol=0.02)


def test_every_noise_level_is_right_with_fresh_noise():
    """One step of either sampler from true noisy points gives points with the right spread."""
    rng = np.random.default_rng(3)
    guess = endless(np.zeros((1, 2)), 1.0)
    for fresh in (0.0, 1.0):
        x = walk(guess, np.geomspace(157, 0.01, 400), 20_000, rng, fresh)
        assert abs(x.std() - 1) < 0.02, (fresh, x.std())


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok", name)
