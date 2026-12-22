"""Reference for the LightGCN graph figure: K-layer LightGCN with identity
layer-0 embeddings, computed directly as layer-averaged embeddings over the
full symmetric normalized adjacency matrix, E = (1/(K+1)) sum_k A^k, scores
E E^T. Writes lightgcn-graph.fixture.json.

Usage: python3 -I lightgcn-graph.gen.py   (from this directory)
"""
import json
import numpy as np

rng = np.random.default_rng(12)
cases = []
for c in range(40):
    nu, ni = int(rng.integers(3, 9)), int(rng.integers(3, 11))
    adj = rng.random((nu, ni)) < rng.uniform(0.2, 0.55)
    for u in range(nu):  # every user has an item, as in the figure's example
        if not adj[u].any():
            adj[u, rng.integers(ni)] = True
    n = nu + ni
    A = np.zeros((n, n))
    A[:nu, nu:] = adj
    A[nu:, :nu] = adj.T
    deg = A.sum(1)
    inv = np.where(deg > 0, 1 / np.sqrt(np.maximum(deg, 1)), 0)
    At = inv[:, None] * A * inv[None, :]
    for K in range(0, 4):
        E = sum(np.linalg.matrix_power(At, k) for k in range(K + 1)) / (K + 1)
        S = E @ E.T
        cases.append({
            "users": nu, "items": ni, "K": K,
            "edges": [[int(u), int(i)] for u, i in zip(*np.nonzero(adj))],
            "scores": np.round(S[:nu, nu:], 12).tolist(),
        })
json.dump(cases, open("lightgcn-graph.fixture.json", "w"))
print(len(cases), "cases")
