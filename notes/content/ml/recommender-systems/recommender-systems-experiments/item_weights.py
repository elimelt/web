"""EASE (Steck 2019): every book votes for every other, with weights in closed form."""
import numpy as np


def fit(X, penalty=20):
    # X[u, i] is 1 if reader u rated book i.
    # G[i, j] is how many readers rated both i and j.
    G = (X.T @ X).toarray().astype(float)
    G[np.diag_indices_from(G)] += penalty
    P = np.linalg.inv(G)
    B = -P / np.diag(P)
    # A book gets no weight for itself.
    np.fill_diagonal(B, 0)
    return B


def recommend(X, B, reader, n=10):
    votes = X[reader] @ B
    votes = np.asarray(votes).ravel()
    votes[X[reader].indices] = -np.inf
    return np.argsort(-votes)[:n]
