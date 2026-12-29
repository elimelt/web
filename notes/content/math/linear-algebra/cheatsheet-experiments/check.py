"""Tries the rules of the linear algebra cheatsheet on random real matrices.

A run that passes is a test, not a proof. Row reduction is exact (fractions), the rest is NumPy and SciPy.
Definitions, the Jordan form and the inner product line are not covered.

    python3 check.py        # a few seconds; exit status 1 if any rule fails
"""
import sys
from collections import Counter
from fractions import Fraction

import numpy as np
import scipy.linalg as sla

rng = np.random.default_rng(0)
passed, failed = Counter(), Counter()
det, inv, norm, trace, rank = np.linalg.det, np.linalg.inv, np.linalg.norm, np.trace, np.linalg.matrix_rank
eig, solve, eye = np.linalg.eigvals, np.linalg.solve, np.eye


def check(rule, holds):
    (passed if bool(holds) else failed)[rule] += 1


def close(a, b):
    return np.allclose(a, b, atol=1e-7, rtol=1e-7)


def reduce(M):
    """Reduced row echelon form in exact arithmetic, and the pivot columns."""
    M = [[Fraction(int(x)) for x in row] for row in np.asarray(M)]
    pivots, r = [], 0
    for c in range(len(M[0])):
        p = next((i for i in range(r, len(M)) if M[i][c] != 0), None)
        if p is None:
            continue
        M[r], M[p] = M[p], M[r]
        M[r] = [x / M[r][c] for x in M[r]]
        for i in range(len(M)):
            if i != r:
                M[i] = [a - M[i][c] * b for a, b in zip(M[i], M[r])]
        pivots.append(c)
        r += 1
        if r == len(M):
            break
    return np.array([[float(x) for x in row] for row in M]), pivots


def integers(m, n, r):
    """A random m x n integer matrix of rank at most r."""
    return rng.integers(-3, 4, (m, r)) @ rng.integers(-3, 4, (r, n)) if r else np.zeros((m, n), int)


def invertible(n):
    return rng.normal(size=(n, n)) + n * eye(n)


def same_set(a, b, tol=1e-5):
    """Two lists of eigenvalues agree, in some order."""
    a, b = list(np.asarray(a, complex)), list(np.asarray(b, complex))
    if len(a) != len(b):
        return False
    for z in a:
        j = int(np.argmin([abs(z - y) for y in b]))
        if abs(z - b.pop(j)) > tol * (1 + abs(z)):
            return False
    return True


def null(A):
    return sla.null_space(A) if A.any() else eye(A.shape[1])


def pivots_systems_subspaces():
    for _ in range(400):
        m, n = (int(x) for x in rng.integers(1, 6, 2))
        A = integers(m, n, int(rng.integers(0, min(m, n) + 1)))
        R, piv = reduce(A)
        r, N, L = len(piv), null(A), null(A.T)
        check("pivots = rank A = rank A^T = rank A^T A", r == rank(A) == rank(A.T) == rank(A.T @ A))
        check("pivot in every column <=> N(A) = 0", (r == n) == (N.shape[1] == 0))
        solvable = all(len(reduce(np.c_[A, eye(m, dtype=int)[:, i]])[1]) == r for i in range(m))
        check("pivot in every row <=> Ax = b always solvable", (r == m) == solvable)
        if r == n:
            check("left inverse", close(inv(A.T @ A) @ A.T @ A, eye(n)))
            _, keep = reduce(np.c_[A, eye(m, dtype=int)])
            check("[A | I] extends independent columns to a basis", keep[:n] == list(range(n)) and len(keep) == m)
        if r == m:
            check("right inverse", close(A @ A.T @ inv(A @ A.T), eye(m)))

        b = rng.integers(-3, 4, m) if rng.random() < 0.5 else A @ rng.integers(-3, 4, n)
        x = np.linalg.pinv(A) @ b
        consistent = n not in reduce(np.c_[A, b])[1]
        check("solution <=> no pivot in the last column", consistent == close(A @ x, b))
        check("no solution <=> rank goes up by one", rank(np.c_[A, b]) == r + (not consistent))
        check("Fredholm", consistent == close(L.T @ b, 0))
        check("normal equations always solvable", close(A.T @ A @ x, A.T @ b))
        z = x + N @ rng.normal(size=N.shape[1])
        check("A^+ b is the shortest solution", close(A @ z, A @ x) and norm(z) >= norm(x) - 1e-9)

        check("pivot columns of A are a basis of C(A)", rank(A[:, piv]) == r if r else True)
        check("nonzero rows of R are a basis of the row space", rank(np.r_[A, R[:r]]) == r)
        free = [c for c in range(n) if c not in piv]
        S = np.zeros((n, len(free)))
        for j, c in enumerate(free):
            S[c, j], S[piv, j] = 1, -R[:r, c]
        check("one null space vector per free variable", not free or (close(A @ S, 0) and rank(S) == n - r))
        check("null and row space fill R^n", rank(np.r_[A, N.T]) == n and close(A @ N, 0))
        check("column and left null space fill R^m", rank(np.c_[A, L]) == m and close(A.T @ L, 0))

        U, W = integers(5, 3, 2), integers(5, 3, 3)
        meet = null(np.c_[U, -W]).shape[1] - null(U).shape[1] - null(W).shape[1]
        check("dim(U + W)", rank(np.c_[U, W]) == rank(U) + rank(W) - meet)


def rules():
    for _ in range(200):
        n = int(rng.integers(2, 6))
        A, B, C = invertible(n), invertible(n), invertible(n)
        c, d = float(rng.uniform(0.5, 3)), det(A)
        check("transpose and inverse of a product",
              close((A @ B).T, B.T @ A.T) and close(inv(A @ B), inv(B) @ inv(A)))
        check("inverse of A^T and cA", close(inv(A.T), inv(A).T) and close(inv(c * A), inv(A) / c))
        check("det AB, A^T, A^-1", np.isclose(det(A @ B), d * det(B)) and np.isclose(det(A.T), d)
              and np.isclose(det(inv(A)), 1 / d))
        check("det cA = c^n det A", np.isclose(det(c * A), c**n * d))
        X, Y = rng.normal(size=(n, n + 2)), rng.normal(size=(n + 2, n))
        check("tr AB = tr BA, not square", np.isclose(trace(X @ Y), trace(Y @ X)))
        check("tr ABC cyclic", close([trace(B @ C @ A), trace(C @ A @ B)], trace(A @ B @ C)))
        u, v = rng.normal(size=(2, n))
        check("x^T A y = tr(A y x^T)", np.isclose(u @ A @ v, trace(A @ np.outer(v, u))))
        P, Q = integers(n, 4, 2), integers(4, n, 3)
        check("rank AB, rank A + B", rank(P @ Q) <= min(rank(P), rank(Q)) and rank(P + Q.T) <= rank(P) + rank(Q))

        k = P.shape[1]
        check("rank AB from below", rank(P @ Q) >= rank(P) + rank(Q) - k)
        E = A.copy(); E[[0, 1]] = E[[1, 0]]
        check("swap flips det", np.isclose(det(E), -d))
        E = A.copy(); E[0] *= c
        check("scaling a row scales det", np.isclose(det(E), c * d))
        E = A.copy(); E[1] += c * E[0]
        check("adding a row keeps det", np.isclose(det(E), d))
        minor = np.array([[det(np.delete(np.delete(A, i, 0), j, 1)) for j in range(n)] for i in range(n)])
        terms = A * minor * (-1.0) ** np.add.outer(range(n), range(n))
        check("expansion along any row or column", close(terms.sum(0), d) and close(terms.sum(1), d))
        b, i = rng.normal(size=n), int(rng.integers(n))
        Ai = A.copy(); Ai[:, i] = b
        check("Cramer", np.isclose(det(Ai) / d, solve(A, b)[i]))
        (a_, b_), (c_, d_) = M = rng.normal(size=(2, 2))
        check("2 x 2 inverse", close(inv(M), np.array([[d_, -b_], [-c_, a_]]) / (a_ * d_ - b_ * c_)))
        root = np.sqrt(complex(trace(M) ** 2 - 4 * det(M)))
        check("2 x 2 eigenvalues", same_set(eig(M), [(trace(M) + root) / 2, (trace(M) - root) / 2]))
        q = 1 + v @ inv(A) @ u
        check("det(A + uv^T)", np.isclose(det(A + np.outer(u, v)), q * d))
        if abs(q) > 1e-3:
            check("Sherman-Morrison", close(inv(A + np.outer(u, v)), inv(A) - inv(A) @ np.outer(u, v) @ inv(A) / q))


def false_rules():
    """One counterexample for each line of the right-hand column, and for other claims of the form "not always"."""
    A, B, C, I = np.array([[1, 2], [3, 4]]), np.array([[0, 1], [1, 0]]), np.array([[1, 0], [0, 0]]), eye(2)
    N, S, T = np.array([[0, 1], [0, 0]]), np.array([[2, 1], [1, 0]]), np.array([[0, 1], [1, 1]])
    check("not: AB = BA", not close(A @ B, B @ A))
    check("not: (AB)^T = A^T B^T", not close((A @ B).T, A.T @ B.T))
    check("not: (AB)^-1 = A^-1 B^-1", not close(inv(A @ B), inv(A) @ inv(B)))
    check("not: (A+B)^2 = A^2 + 2AB + B^2", not close((A + B) @ (A + B), A @ A + 2 * A @ B + B @ B))
    check("not: AB = AC gives B = C", close(C @ A, C @ np.array([[1, 2], [0, 0]])))
    check("not: det(A+B) = det A + det B", np.isclose(det(I + I), 4) and det(I) + det(I) == 2)
    check("not: tr AB = tr A tr B", trace(I @ I) == 2)
    check("not: tr ABC = tr ACB", trace(A @ B @ C) == 2 and trace(A @ C @ B) == 3)
    check("not: rank AB = rank BA", rank(N @ C) == 0 and rank(C @ N) == 1)
    check("not: rank AB = the smaller rank", rank(N @ N) == 0)
    check("not: rank(A+B) = rank A + rank B", rank(I + I) == 2)
    check("not: symmetric times symmetric", not close(S @ T, (S @ T).T))
    planes = np.array([[1, 0], [0, 1], [1, 1]])
    check("no solution without parallel lines", rank(planes) == 2 and rank(np.c_[planes, [0, 0, 1]]) == 3)
    check("same invariants, not similar", rank(np.array([[1, 1], [0, 1]]) - I) == 1)
    check("leading minors >= 0, not semidefinite", np.linalg.eigvalsh(np.diag([0.0, -1.0]))[0] < 0)
    Z = np.array([[1, 1j], [1j, -1]])
    check("complex symmetric, not diagonalizable", close(Z, Z.T) and close(Z @ Z, 0) and rank(Z) == 1)
    check("page's 2 x 2 example", same_set(eig(np.array([[4, 1], [2, 3]])), [5, 2]))
    E = np.array([[4, 1], [2, 3]])
    check("Cayley-Hamilton, page's example", close(E @ E - 7 * E + 10 * I, 0))
    J = np.array([[0.9, 10], [0, 0.9]])
    check("dies out after growing", norm(np.linalg.matrix_power(J, 9), 2) > 38 > 1e-6 > norm(np.linalg.matrix_power(J, 299), 2))
    check("x' = Ax dies out after growing", norm(sla.expm(np.array([[-1, 50], [0, -1]])), 2) > 18
          and norm(sla.expm(40 * np.array([[-1, 50], [0, -1]])), 2) < 1e-6)
    check("different eigenvalues, none real", close(eig(np.array([[0, -1], [1, 0]])).real, 0))
    M = np.array([[1.0, 2.0], [2.0, 4.0], [3.0, 6.0]])
    Q, R = np.linalg.qr(M)
    check("Q of dependent columns is no basis of C(A)", rank(np.c_[M, Q]) == 2 > rank(M))
    check("QR of a rank 1 matrix", close(Q @ R, M) and close(Q.T @ Q, I) and not close(Q @ Q.T, eye(3)))


def geometry_and_bases():
    for _ in range(200):
        a, b, c = rng.normal(size=(3, 3))
        x = np.cross(a, b)
        cosine = a @ b / (norm(a) * norm(b))
        check("length of the cross product", np.isclose(norm(x), norm(a) * norm(b) * np.sqrt(1 - cosine**2)))
        check("cross product by components",
              close(x, [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]))
        check("cross product", close([x @ a, x @ b], 0) and close(np.cross(b, a), -x))
        check("triple product", np.isclose(a @ np.cross(b, c), det(np.c_[a, b, c])))
        check("Cauchy-Schwarz, triangle", abs(a @ b) <= norm(a) * norm(b) and norm(a + b) <= norm(a) + norm(b))
        s = rng.uniform(0.1, 3)
        check("equality cases", np.isclose(abs(a @ (-s * a)), norm(a) * norm(s * a))
              and np.isclose(norm(a + s * a), norm(a) + norm(s * a)) and norm(a - s * a) < norm(a) + norm(s * a) - 1e-9)
        check("parallelogram", np.isclose(norm(a + b) ** 2 + norm(a - b) ** 2, 2 * norm(a) ** 2 + 2 * norm(b) ** 2))

        V, y = rng.normal(size=(5, 3)), rng.normal(size=5)
        P, Q = V @ inv(V.T @ V) @ V.T, np.linalg.qr(V)[0]
        U = []
        for v in V.T:
            U.append(v - sum((v @ u) / (u @ u) * u for u in U))
        U = np.array(U).T
        check("Gram-Schmidt", close(U.T @ U, np.diag(np.diag(U.T @ U))) and rank(np.c_[U, V]) == 3)
        check("three projection formulas agree",
              close(P @ y, Q @ Q.T @ y) and close(P @ y, sum((y @ w) / (w @ w) * w for w in U.T)))
        check("the rest is perpendicular", close(V.T @ (y - P @ y), 0))
        check("nothing in W is nearer", norm(y - P @ y) <= norm(y - V @ rng.normal(size=3)))

        B, C, A = invertible(3), invertible(3), rng.normal(size=(3, 3))
        in_b = solve(B, a)
        check("C- to B-coordinates", close(inv(B) @ C @ solve(C, a), in_b) and close(B @ (inv(B) @ C), C))
        check("a map in B-coordinates", close(inv(B) @ A @ B @ in_b, solve(B, A @ a)))
        O = np.linalg.qr(B)[0]
        check("orthonormal basis", close(solve(O, a), [a @ o for o in O.T]))


def kinds_and_eigenvalues():
    for _ in range(150):
        n = int(rng.integers(2, 6))
        M, x, y = rng.normal(size=(n, n)), rng.normal(size=n), rng.normal(size=n)
        S = M + M.T
        w, V = np.linalg.eigh(S)
        check("symmetric", close(V @ np.diag(w) @ V.T, S) and close(V.T @ V, eye(n)))
        check("x^T A x / x^T x", w[0] - 1e-9 <= x @ S @ x / (x @ x) <= w[-1] + 1e-9)
        K = M - M.T
        check("skew-symmetric", close(eig(K).real, 0) and close(x @ K @ x, 0) and (n % 2 == 0 or close(det(K), 0)))
        Q = np.linalg.qr(M)[0]
        check("orthogonal", np.isclose(abs(det(Q)), 1) and np.isclose(Q @ x @ (Q @ y), x @ y) and close(abs(eig(Q)), 1))
        G, k = invertible(n), int(rng.integers(1, n))
        P = G @ np.diag([1.0] * k + [0.0] * (n - k)) @ inv(G)
        check("projection", close(P @ P, P) and np.isclose(trace(P), k) and rank(P, tol=1e-8) == k
              and same_set(eig(P), [1] * k + [0] * (n - k)) and close((eye(n) - P) @ (eye(n) - P), eye(n) - P))
        N = np.triu(M, 1)
        powers = [np.linalg.matrix_power(N, i) for i in range(n + 1)]
        check("nilpotent", close(powers[n], 0) and close(inv(eye(n) - N), sum(powers[:n])))
        T = np.triu(M)
        check("triangular", np.isclose(det(T), np.prod(np.diag(T))) and same_set(eig(T), np.diag(T)))
        for D in (M @ M.T + 0.1 * eye(n), S):
            tests = [(np.linalg.eigvalsh(D) > 0).all(), all(det(D[:i, :i]) > 0 for i in range(1, n + 1))]
            try:
                L = np.linalg.cholesky(D)
                tests.append(close(L @ L.T, D) and (np.diag(L) > 0).all())
            except np.linalg.LinAlgError:
                tests.append(False)
            check("positive definite: three tests agree", len({bool(t) for t in tests}) == 1)
        W = rng.random((n, n))
        W /= W.sum(0)
        check("column-stochastic", min(abs(eig(W) - 1)) < 1e-8 and max(abs(eig(W))) < 1 + 1e-8)

        lam = eig(M)
        check("sum and product", np.isclose(lam.sum(), trace(M)) and np.isclose(np.prod(lam), det(M)))
        check("conjugate pairs", same_set(lam, lam.conj()))
        check("cA", same_set(-2 * lam, eig(-2 * M)))
        check("A + cI, A^2, A^-1, A^T, e^A", same_set(lam + 3, eig(M + 3 * eye(n))) and same_set(lam**2, eig(M @ M))
              and same_set(1 / lam, eig(inv(M))) and same_set(lam, eig(M.T)) and same_set(np.exp(lam), eig(sla.expm(M))))
        X, Y = rng.normal(size=(n, n + 2)), rng.normal(size=(n + 2, n))
        check("AB and BA, same size", same_set(eig(M @ S), eig(S @ M)))
        check("AB and BA", same_set(eig(X @ Y), sorted(eig(Y @ X), key=abs)[2:]))
        check("similar", same_set(lam, eig(solve(G, M @ G))))
        coefficients = np.poly(M)
        check("Cayley-Hamilton", close(sum(c * np.linalg.matrix_power(M, n - i) for i, c in enumerate(coefficients)), 0))
        size = max(abs(lam))
        far = norm(np.linalg.matrix_power(M / size * 0.9, 400)), norm(np.linalg.matrix_power(M / size * 1.1, 400))
        check("x_{k+1} = Ax_k", far[0] < 1e-6 and far[1] > 1e6)
        top = max(lam.real)
        flow = norm(sla.expm(40 * (M - (top + 1) * eye(n)))), norm(sla.expm(40 * (M - (top - 1) * eye(n))))
        check("x' = Ax", flow[0] < 1e-6 and flow[1] > 1e6)


def factorizations_and_maps():
    for _ in range(150):
        m, n = (int(x) for x in rng.integers(2, 6, 2))
        A, M = rng.normal(size=(m, n)), rng.normal(size=(n, n))
        U, s, Vt = np.linalg.svd(A, full_matrices=False)
        k = len(s)
        check("SVD", close((U * s) @ Vt, A) and k == min(m, n)
              and close(s**2, np.sort(np.linalg.eigvalsh(A.T @ A))[::-1][:k]))
        check("pseudoinverse", close(Vt.T @ np.diag(1 / s) @ U.T, np.linalg.pinv(A)))
        check("best rank k", np.isclose(norm(A - s[0] * np.outer(U[:, 0], Vt[0]), 2), s[1]))
        check("norms", np.isclose(norm(A, 2), s[0]) and np.isclose(norm(A) ** 2, trace(A.T @ A))
              and np.isclose(norm(A) ** 2, (s**2).sum()) and np.isclose(norm(A, 1), abs(A).sum(0).max())
              and np.isclose(norm(A, np.inf), abs(A).sum(1).max()))
        sm = np.linalg.svd(M)[1]
        check("condition number", np.isclose(norm(M, 2) * norm(inv(M), 2), sm[0] / sm[-1]))
        P, L, R = sla.lu(M)
        check("PA = LU", close(P.T @ M, L @ R))
        Q, R = np.linalg.qr(A)
        check("QR", close(Q @ R, A) and close(Q.T @ Q, eye(k)))

        t, h = rng.uniform(0, 2 * np.pi, 2)
        u = np.array([np.cos(t), np.sin(t)])
        turn = np.array([[np.cos(t), -np.sin(t)], [np.sin(t), np.cos(t)]])
        mirror = np.array([[np.cos(2 * t), np.sin(2 * t)], [np.sin(2 * t), -np.cos(2 * t)]])
        check("rotation", np.isclose(det(turn), 1) and same_set(eig(turn), [np.exp(1j * t), np.exp(-1j * t)])
              and close(turn @ [np.cos(h), np.sin(h)], [np.cos(h + t), np.sin(h + t)]))
        check("reflection", close(mirror, 2 * np.outer(u, u) - eye(2)) and close(mirror @ u, u)
              and same_set(eig(mirror), [1, -1]))
        check("projection on a line", same_set(eig(np.outer(u, u)), [1, 0]))

        A, B, C, D = rng.normal(size=(4, 2, 2))
        check("Kronecker", close(np.kron(A, B) @ np.kron(C, D), np.kron(A @ C, B @ D))
              and close((A @ C @ B).flatten("F"), np.kron(B.T, A) @ C.flatten("F")))
        check("vec with rows stacked", close((A @ C @ B).ravel(), np.kron(A, B.T) @ C.ravel()))


def svd_bases_and_least_squares():
    for _ in range(150):
        m, n = (int(x) for x in rng.integers(2, 6, 2))
        A = integers(m, n, int(rng.integers(1, min(m, n) + 1))).astype(float)
        U, s, Vt = np.linalg.svd(A)
        V, r = Vt.T, rank(A)
        check("the SVD holds bases of the four subspaces", close(A @ V[:, r:], 0) and close(A.T @ U[:, r:], 0)
              and rank(np.c_[A, U[:, :r]]) == r and rank(np.r_[A, V[:, :r].T]) == r)
        check("u_i = A v_i / s_i", close(A @ V[:, :r] / s[:r], U[:, :r]))
        A, b = rng.normal(size=(6, 3)), rng.normal(size=6)
        Q, R = np.linalg.qr(A)
        check("Rx = Q^T b is least squares", close(solve(R, Q.T @ b), np.linalg.lstsq(A, b, rcond=None)[0]))
        check("condition number of A^T A", np.isclose(np.linalg.cond(A.T @ A), np.linalg.cond(A) ** 2))


def complex_matrices():
    """The page's last paragraph: A^H for A^T everywhere, except in three rules."""
    def draw(*shape):
        return rng.normal(size=shape) + 1j * rng.normal(size=shape)

    H = lambda A: A.conj().T
    for _ in range(150):
        A, b, M, B, X = draw(5, 3), draw(5), draw(3, 3), draw(3, 3), draw(3, 3)
        x = inv(H(A) @ A) @ H(A) @ b
        check("C: least squares", close(x, np.linalg.lstsq(A, b, rcond=None)[0]))
        Q, R = np.linalg.qr(A)
        check("C: projection and QR", close(Q @ H(Q) @ b, A @ x) and close(H(Q) @ Q, eye(3)) and close(solve(R, H(Q) @ b), x))
        w = []
        for v in A.T:
            w.append(v - sum((u.conj() @ v) / (u.conj() @ u) * u for u in w))
        G = H(np.array(w).T) @ np.array(w).T
        check("C: Gram-Schmidt", close(G, np.diag(np.diag(G))))
        low = draw(5, 2) @ draw(2, 3)
        check("C: four subspaces", close(H(sla.null_space(low)) @ H(low), 0) and rank(np.c_[H(low), sla.null_space(low)]) == 3
              and close(H(low) @ sla.null_space(H(low)), 0) and rank(np.c_[low, sla.null_space(H(low))]) == 5)
        R = sla.lu(low, permute_l=True)[1][:2]
        check("C: conjugated rows of R span C(A^H)", rank(np.c_[H(low), H(R)]) == 2 and rank(np.c_[H(low), R.T]) > 2)
        p, q = b[:3], b[2:]
        check("C: dot product, projection on a line", np.isclose(p.conj() @ q, np.vdot(p, q))
              and np.isclose(q.conj() @ p, np.conj(p.conj() @ q))
              and close(p.conj() @ (q - (p.conj() @ q) / (p.conj() @ p) * p), 0))
        check("C: products, inverse, trace", close(H(M @ B), H(B) @ H(M)) and close(inv(H(M)), H(inv(M)))
              and np.isclose(b[:3].conj() @ M @ b[2:], trace(M @ np.outer(b[2:], b[:3].conj()))))
        S = M + H(M)
        lam, V = np.linalg.eigh(S)
        ray = (b[:3].conj() @ S @ b[:3]) / (b[:3].conj() @ b[:3])
        check("C: Hermitian", close(V @ np.diag(lam) @ H(V), S) and close(ray.imag, 0) and lam[0] <= ray.real <= lam[-1])
        L = np.linalg.cholesky(H(A) @ A)
        check("C: A^H A, Cholesky", close(L @ H(L), H(A) @ A))
        W = np.linalg.qr(M)[0]
        check("C: unitary", np.isclose(abs(det(W)), 1) and close(abs(eig(W)), 1))
        U, s, Vh = np.linalg.svd(A, full_matrices=False)
        check("C: SVD, Frobenius norm", close(s**2, np.linalg.eigvalsh(H(A) @ A)[::-1])
              and close(H(Vh) @ np.diag(1 / s) @ H(U), np.linalg.pinv(A)) and np.isclose(norm(A) ** 2, trace(H(A) @ A).real))
        u, v = b[:3], b[2:]
        q = 1 + v.conj() @ inv(M) @ u
        check("C: rank-one update", np.isclose(det(M + np.outer(u, v.conj())), q * det(M)))
        check("C: three rules keep A^T", np.isclose(det(M.T), det(M)) and same_set(eig(M.T), eig(M))
              and close((M @ X @ B).flatten("F"), np.kron(B.T, M) @ X.flatten("F")))
        check("C: and fail with A^H", not np.isclose(det(H(M)), det(M)) and not same_set(eig(H(M)), eig(M)))


def work(n):
    """Multiplications, divisions and subtractions in LU and in Cholesky (square roots counted as one)."""
    lu = sum((n - k) + 2 * (n - k) ** 2 for k in range(1, n + 1))
    cholesky = sum(1 + (n - k) + (n - k) * (n - k + 1) for k in range(1, n + 1))
    return lu, cholesky


if __name__ == "__main__":
    with np.errstate(over="ignore"):
        for part in (pivots_systems_subspaces, rules, false_rules, geometry_and_bases, kinds_and_eigenvalues, factorizations_and_maps,
                     svd_bases_and_least_squares, complex_matrices):
            part()
    lu, cholesky = work(1000)
    check("Cholesky takes half the arithmetic of LU", abs(cholesky / lu - 0.5) < 0.01)
    print(f"{sum(passed.values()):,} checks of {len(passed)} rules hold")
    for rule, times in failed.items():
        print(f"FAILED {times} times: {rule}")
    sys.exit(bool(failed))
