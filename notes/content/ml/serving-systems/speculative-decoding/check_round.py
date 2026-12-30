"""One checking step of speculative decoding, as printed in the note."""

import numpy as np


def check(guesses, draft, target, rng):
    # draft[i], target[i]: each model's probabilities for
    # every word at guess i. target has one row more.
    out = []
    for x, d, t in zip(guesses, draft, target):
        if rng.random() < t[x] / d[x]:
            out.append(x)
            continue
        left = np.maximum(t - d, 0)
        out.append(rng.choice(len(t), p=left / left.sum()))
        return out
    out.append(rng.choice(len(t), p=target[-1]))
    return out
