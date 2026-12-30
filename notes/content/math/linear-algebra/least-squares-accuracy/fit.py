import numpy as np
from scipy.linalg import solve_triangular


def fit(A, b):
    Q, r = A.astype(float), b.astype(float)
    n = Q.shape[1]
    R, c = np.eye(n), np.zeros(n)
    for j in range(n):
        q = Q[:, j]
        c[j] = q @ r / (q @ q)
        r -= c[j] * q
        for k in range(j + 1, n):
            R[j, k] = q @ Q[:, k] / (q @ q)
            Q[:, k] -= R[j, k] * q
    return solve_triangular(R, c), r
