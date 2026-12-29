"""Does check() leave the target's distribution alone? python3 test_check_round.py

Two made-up models over five words, each a table of next-word probabilities
that depend on the last word. Rounds are joined until three words are out, and the
125 possible texts are counted against their exact probabilities. The same
count has to catch the wrong rule, which redraws from the target.
"""

import inspect

import numpy as np

import check_round
from check_round import check

V, N, GUESSES = 5, 30_000, 2


def tables(kind, rng):
    target = rng.dirichlet(np.ones(V) * 0.7, V)
    if kind == "unrelated":
        return target, rng.dirichlet(np.ones(V) * 0.7, V)
    if kind == "close":
        return target, 0.9 * target + 0.1 * rng.dirichlet(np.ones(V), V)
    if kind == "same":
        return target, target.copy()
    draft = np.zeros((V, V))  # always says word 0
    draft[:, 0] = 1
    return target, draft


def text(target, draft, rng, step):
    out = [0]
    while len(out) < 4:
        guesses, last = [], out[-1]
        for _ in range(GUESSES):
            last = int(rng.choice(V, p=draft[last]))
            guesses.append(last)
        seen = [out[-1], *guesses]
        out += [int(x) for x in step(guesses, draft[seen[:-1]], target[seen], rng)]
    return out[1:4]


def off(target, draft, step, seed):
    """Chi-square of the 125 counts, in standard deviations from its mean."""
    rng = np.random.default_rng(seed)
    seen = np.zeros((V, V, V))
    for _ in range(N):
        seen[tuple(text(target, draft, rng, step))] += 1
    exact = N * target[0][:, None, None] * target[:, :, None] * target[None]
    big = exact >= 5
    chi = ((seen - exact)[big] ** 2 / exact[big]).sum()
    dof = big.sum() - 1
    return (chi - dof) / np.sqrt(2 * dof)


source = inspect.getsource(check)
assert "np.maximum(t - d, 0)" in source
scope = {"np": np}
exec(source.replace("np.maximum(t - d, 0)", "t"), scope)
wrong = scope["check"]

if __name__ == "__main__":
    lines = open(check_round.__file__).read().splitlines()
    assert max(map(len, lines)) <= 72
    for i, kind in enumerate(["unrelated", "close", "one word", "same"]):
        target, draft = tables(kind, np.random.default_rng(i))
        right, bad = off(target, draft, check, 10 + i), off(target, draft, wrong, 20 + i)
        print(f"{kind:10} right rule {right:6.1f}   redraw from the target {bad:8.1f}")
        assert abs(right) < 4
        assert bad > 8 or kind == "same"
