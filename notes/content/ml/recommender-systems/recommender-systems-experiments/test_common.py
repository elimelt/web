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

# implicit's weight on a one is alpha itself, on a zero 1
c.NU, c.NI = 80, 12
U, V = c.ials(X, 4, 3, 2, 300, 0)
P = D[:, :]
W = np.where(P > 0, 2., 1.)
hand = np.array([np.linalg.solve(V.T @ (W[q][:, None] * V) + 3 * np.eye(4), V.T @ (W[q] * P[q])) for q in range(80)])
assert abs(hand - U).max() < 1e-3
print("ok")
