import numpy as np


def undo(A, b, tol):
    """The x that A sends nearest to b, using only the
    parts with sigma above tol times the largest."""
    U, s, Vt = np.linalg.svd(A, full_matrices=False)
    keep = s > tol * s[0]
    inside = U[:, keep].T @ b
    return Vt[keep].T @ (inside.T / s[keep]).T
