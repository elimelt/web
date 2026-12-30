import numpy as np

def step(W, X, Y, rate=0.1):
    """W: classes x features. X: a review per row.
    Y: a row per review, 1 for its class, else 0."""
    S = X @ W.T
    S -= S.max(axis=1, keepdims=True)
    P = np.exp(S)
    P /= P.sum(axis=1, keepdims=True)
    return W + rate * (Y - P).T @ X / len(X)
