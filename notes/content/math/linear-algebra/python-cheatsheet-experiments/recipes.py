"""The cheatsheet's snippets, run by test_recipes.py."""
# --- imports
import numpy as np
import scipy.linalg as sla

# --- shapes
v = np.array([3.0, 4.0])
w = np.array([1.0, 2.0])
v.shape              # (2,): no row, no column
v.T.shape            # (2,): .T did nothing
v[:, None].shape     # (2, 1), a column
v[None, :].shape     # (1, 2), a row
v @ w.T              # 11.0, still a number
np.outer(v, w)       # [[3. 6.] [4. 8.]]

# --- build
A = np.array([[2.0, 1, 0],
              [1, 3, 1],
              [0, 1, 4]])
np.eye(3)
np.zeros((3, 3))
np.diag([1, 2, 3])       # matrix from a list
np.diag(A)               # [2. 3. 4.]
np.column_stack([v, w])  # vectors as columns
np.vstack([v, w])        # vectors as rows
np.random.default_rng(0).normal(size=(3, 3))

# --- products
v + 2 * w            # [5. 8.]
v @ w                # 11.0
A @ A                # A * A is entry by entry
np.linalg.matrix_power(A, 5)
A.T                  # A.conj().T if complex
np.trace(A)          # 9.0
np.vdot([1j], [1j])  # 1, but @ gives -1
np.cross([1, 0, 0], [0, 1, 0])  # [0 0 1]

# --- norms
np.linalg.norm(v)          # 5.0, length
np.linalg.norm(v - w)      # 2.83, distance
np.linalg.norm(v, 1)       # 7.0, sum of |v_i|
np.linalg.norm(v, np.inf)  # 4.0, max |v_i|
v / np.linalg.norm(v)      # [0.6 0.8]

G = np.array([[1.0, 2], [3, 4]])
np.linalg.norm(G)          # 5.48, Frobenius
np.linalg.norm(G, 2)       # 5.46, max stretch
np.linalg.norm(G, 1)       # 6.0, max column sum
np.linalg.norm(G, np.inf)  # 7.0, max row sum
np.linalg.norm(G, axis=1)  # [2.24 5.], by row


# --- angle
def angle(u, v):
    """Radians, from 0 to pi."""
    u = u / np.linalg.norm(u)
    v = v / np.linalg.norm(v)
    return 2 * np.arctan2(np.linalg.norm(u - v),
                          np.linalg.norm(u + v))


# --- solve
b = np.array([1.0, 2.0, 3.0])
x = np.linalg.solve(A, b)  # A @ x = b

# Also warns if A is nearly singular
x = sla.solve(A, b)

# Several b at once, as columns
bs = np.column_stack([b, 2 * b])
xs = np.linalg.solve(A, bs)

# The same A, a new b each time: factor once,
# then repeat only lu_solve
lu = sla.lu_factor(A)
x = sla.lu_solve(lu, b)

# A symmetric and positive definite
c = sla.cho_factor(A)
x = sla.cho_solve(c, b)

# Triangular
T = np.triu(A)
y = sla.solve_triangular(T, b, lower=False)

# --- lstsq
t = np.array([0.0, 1.0, 2.0])
M = np.column_stack([np.ones(3), t])
z, res, rank, s = np.linalg.lstsq(M, [1, 2, 4])
z      # [0.83 1.5], so 0.83 + 1.5 t
res    # [0.17], squared errors, summed

# --- singular
S = np.array([[.1, .2, .3],
              [.4, .5, .6],
              [.7, .8, .9]])
np.linalg.matrix_rank(S)  # 2, so S is singular
np.linalg.cond(S)         # above 1e16
np.linalg.cond(A)         # 3.73, harmless
np.linalg.slogdet(A)      # (1.0, 2.89): det 18
np.linalg.det(0.1 * np.eye(400))  # 0.0

# --- factor
P, L, U = sla.lu(A)         # A = P @ L @ U
Q, R = np.linalg.qr(M)      # M = Q @ R
C = np.linalg.cholesky(A)   # A = C @ C.T
lam, V = np.linalg.eigh(A)  # A = (V*lam) @ V.T

J = np.array([[0.0, -1], [1, 0]])
mu, W = np.linalg.eig(J)    # J @ W = W * mu
mu                          # [0.+1.j 0.-1.j]

U, s, Vh = np.linalg.svd(M, full_matrices=False)
(U * s) @ Vh                # M again


# --- span
def independent(*vs, rtol=None):
    rank = np.linalg.matrix_rank(vs, rtol=rtol)
    return rank == len(vs)


def in_span(x, *vs, rtol=None):
    rank = np.linalg.matrix_rank
    more = np.array([*vs, x])
    return (rank(more, rtol=rtol)
            == rank(more[:-1], rtol=rtol))


def basis(*vs, rtol=None):
    """Drops each vector that adds no direction.
    Returns the others as columns."""
    kept = np.empty((len(vs[0]), 0))
    for v in vs:
        more = np.column_stack([kept, v])
        if independent(*more.T, rtol=rtol):
            kept = more
    return kept


in_span([3, 5], [1, 2])  # False
basis([1, 2], [2, 4])    # [[1.] [2.]]

# --- spaces
F = np.array([[1.0, 2, 3], [2, 4, 6]])
sla.orth(F).shape        # (2, 1), column space
sla.orth(F.T).shape      # (3, 1), row space
sla.null_space(F).shape  # (3, 2), nullity 2


# --- is
def is_symmetric(A, tol=1e-10):
    if A.shape[0] != A.shape[1]:
        return False
    gap = np.abs(A - A.T).max()
    return gap <= tol * np.abs(A).max()


def is_orthogonal(Q):
    """Square, with orthonormal columns."""
    m, n = Q.shape
    return (m == n
            and np.allclose(Q.T @ Q, np.eye(n)))


def is_rotation(Q):
    return (is_orthogonal(Q)
            and np.linalg.det(Q) > 0)


def is_pos_def(A, tol=1e-12):
    """Real, symmetric, all eigenvalues > 0."""
    if not is_symmetric(A):
        return False
    lam = np.linalg.eigvalsh(A)  # ascending
    return lam[0] > tol * lam[-1]


def perpendicular(u, v, tol=1e-10):
    size = np.linalg.norm(u) * np.linalg.norm(v)
    return abs(np.dot(u, v)) <= tol * size


# --- maps
def project(x, M):
    """Nearest to x in M's column space."""
    Q = sla.orth(M)
    return Q @ (Q.T @ x)


def onto(d):
    """Projects onto the line along d."""
    return np.outer(d, d) / np.dot(d, d)


def mirror(n):
    """Reflects in the plane (or line) through 0
    that is perpendicular to n."""
    return np.eye(len(n)) - 2 * onto(n)


def rotation(theta):
    """Counterclockwise by theta radians."""
    c, s = np.cos(theta), np.sin(theta)
    return np.array([[c, -s], [s, c]])


def shear(k):
    """(x, y) -> (x + k y, y)"""
    return np.array([[1, k], [0, 1]])


project([1, 2, 4], M)  # [0.83 2.33 3.83]


# --- change
def change_basis(B, C):
    """The matrix that turns B-coordinates into
    C-coordinates. Basis vectors are columns."""
    return np.linalg.solve(C, B)


D = np.column_stack([[1, 1], [1, -1]])
change_basis(np.eye(2), D) @ [3, 1]  # [2. 1.]


# --- affine
def affine(A, t):
    """x -> A x + t, as one matrix."""
    n = len(t)
    H = np.eye(n + 1)
    H[:n, :n] = A
    H[:n, n] = t
    return H


def pinhole(d):
    """(x, y, z) -> (d x / z, d y / z, d)"""
    H = np.eye(4)
    H[3] = [0, 0, 1 / d, 0]
    return H


def apply(H, x):
    """Move one point, or points in rows."""
    x = np.asarray(x, dtype=float)
    one = np.ones(x.shape[:-1] + (1,))
    y = np.concatenate([x, one], axis=-1) @ H.T
    return y[..., :-1] / y[..., -1:]
