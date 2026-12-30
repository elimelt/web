"""Compare a gradient with central differences.

    python3 gradcheck.py
"""
import numpy as np


def check(f, G, X, h=1e-6):
    """Relative error of G as the gradient of f at X."""
    assert G.shape == X.shape
    N = np.zeros(X.shape)
    for i in np.ndindex(X.shape):
        E = np.zeros(X.shape)
        E[i] = h
        N[i] = (f(X + E) - f(X - E)) / (2 * h)
    return np.linalg.norm(N - G) / np.linalg.norm(N)


def slope(f, V, X, h=1e-6):
    """How fast f moves along V. Equals <G, V> if G is the gradient."""
    return (f(X + h * V) - f(X - h * V)) / (2 * h)


if __name__ == "__main__":
    rng = np.random.default_rng(0)
    W = rng.normal(size=(4, 4))
    x, d = rng.normal(size=4), rng.normal(size=4)

    loss = lambda x: d @ W @ x
    print(f"W^T d  {check(loss, W.T @ d, x):.0e}")
    print(f"W d    {check(loss, W @ d, x):.1f}")

    loss = lambda W: d @ W @ x
    print(f"d x^T  {check(loss, np.outer(d, x), W):.0e}")
    print(f"x d^T  {check(loss, np.outer(x, d), W):.1f}")

    V = rng.normal(size=W.shape)
    print(f"slope along V  {slope(loss, V, W):.3f}")
    print(f"d x^T predicts {np.sum(np.outer(d, x) * V):.3f}")
    print(f"x d^T predicts {np.sum(np.outer(x, d) * V):.3f}")
