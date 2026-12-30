"""The batched solver against one small regression at a time, and EASE against its definition."""
import numpy as np, scipy.sparse as sp, torch
import common as c

rng = np.random.default_rng(0)
M = sp.random(60, 40, .2, "csr", dtype=np.float32, random_state=0)
F, off = rng.normal(size=(40, 3)).astype(np.float32), rng.normal(size=40).astype(np.float32)
for lam, power in ((2., 0.), (.1, 1.)):
    b, x = c.half_step(M, torch.from_numpy(F), torch.from_numpy(off), lam, power)
    for q in range(60):
        j = M[q].indices
        A = np.c_[np.ones(len(j)), F[j]]
        w = np.linalg.solve(A.T @ A + np.diag([5.] + 3 * [lam * max(len(j), 1) ** power]), A.T @ (M[q].data - off[j]))
        assert np.allclose(w, np.r_[b[q], x[q]], atol=1e-4), q

# EASE: B minimises |X - XB|^2 + lam |B|^2 with a zero diagonal; solve each column directly
c.NI = 12
X = sp.csr_matrix((rng.random((80, 12)) < .3).astype(np.float32))
B, D = c.ease(X, 5.), X.toarray()
for j in range(12):
    o = np.delete(np.arange(12), j)
    w = np.linalg.solve(D[:, o].T @ D[:, o] + 5 * np.eye(11), D[:, o].T @ D[:, j])
    assert np.allclose(B[o, j], w, atol=1e-4)

# recommend: the reader's own books never come back, and the order is that of the summed weights
from item_weights import recommend
got = recommend(X, B, 3, 5)
s = np.where(D[3] > 0, -np.inf, D[3] @ B)
assert not set(got) & set(X[3].indices) and np.allclose(s[got], np.sort(s)[::-1][:5])

# vectors on every cell: at the end each reader's vector solves its own weighted regression
c.NU, c.NI = 80, 12
for alpha in (1, 2, 5):
    U, V = c.cell_vectors(X, 4, 3, alpha, sweeps=200)
    W = np.where(D > 0, alpha, 1.)
    hand = np.array([np.linalg.solve(V.T @ (W[q][:, None] * V) + 3 * np.eye(4), V.T @ (W[q] * D[q])) for q in range(80)])
    assert abs(hand - U).max() < 2e-3, (alpha, abs(hand - U).max())

    assert np.allclose(c.cell_scores(X, 4, 3, alpha)(np.arange(5)), c.cell_vectors(X, 4, 3, alpha)[0][:5] @ c.cell_vectors(X, 4, 3, alpha)[1].T, atol=1e-3)

# the climb finds the top of a hill, and says so when the ladder is too short
rungs = [1, 2, 3, 4, 5]
assert c.climb(lambda a, b: -(a - 2) ** 2 - (b - 4) ** 2, [rungs, rungs], [5, 1]) == ([2, 4], False)
assert c.climb(lambda a: a, [rungs], [1]) == ([5], True)
print("ok")
