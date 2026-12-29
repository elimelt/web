"""Power iteration, as printed in the note."""

import numpy as np


def power_iteration(A, steps, seed=0):
    rng = np.random.default_rng(seed)
    x = rng.normal(size=len(A))
    for _ in range(steps):
        x = A @ x
        # Only the direction matters.
        x /= np.linalg.norm(x)
    # If Ax = λx and |x| = 1, then x·Ax = λ.
    return x, x @ A @ x
