"""Check every formula on the matrix calculus page with central differences.

Each entry is tried on random float64 matrices whose sizes all differ, except
where the formula needs a square one. "Upstream" entries use the loss <D, Z>,
whose gradient at Z is D. Needs only NumPy.

    python3 check_table.py [seeds]
"""
import sys

import numpy as np
from gradcheck import check

inv = np.linalg.inv
ip = lambda P, Q: float(np.sum(P * Q))


def softmax(z):
    e = np.exp(z - z.max())
    return e / e.sum()


def lse(z):
    return z.max() + np.log(np.exp(z - z.max()).sum())


def cases(r):
    g = lambda *s: r.normal(size=s)
    m, n, p, q = 3, 5, 4, 6
    # scalar functions
    a, x = g(n), g(n)
    yield "a^T x", lambda x: a @ x, a, x
    am, X = g(m), g(m, n)
    yield "a^T X b", lambda X: am @ X @ a, np.outer(am, a), X
    A = g(n, m)
    yield "tr(AX)", lambda X: np.trace(A @ X), A.T, X
    yield "|X|_F^2", lambda X: ip(X, X), 2 * X, X
    S = g(n, n)
    yield "x^T A x", lambda x: x @ S @ x, (S + S.T) @ x, x
    A, b = g(p, n), g(p)
    yield "|Ax - b|^2", lambda x: ip(A @ x - b, A @ x - b), 2 * A.T @ (A @ x - b), x
    z = g(n)
    yield "log sum exp z", lse, softmax(z), z
    R = g(n, n) + n * np.eye(n)
    for name, M in (("log|det X|", R), ("log|det X|, det < 0", np.diag([-1.0, 1, 1, 1, 1]) @ R)):
        yield name, lambda X: np.linalg.slogdet(X)[1], inv(M).T, M
    yield "det X", np.linalg.det, np.linalg.det(R) * inv(R).T, R
    u, v = g(n), g(n)
    yield "a^T X^-1 b", lambda X: u @ inv(X) @ v, -inv(R).T @ np.outer(u, v) @ inv(R).T, R
    # Hessians: each row of H is the gradient of one entry of the gradient
    H = S + S.T
    for i in range(n):
        yield "Hessian x^T A x", lambda x, i=i: ((S + S.T) @ x)[i], H[i], x
        yield "Hessian |Ax - b|^2", lambda x, i=i: (2 * A.T @ (A @ x - b))[i], (2 * A.T @ A)[i], x
    # upstream D at Z
    A, X, B, D = g(m, n), g(n, p), g(p, q), g(m, q)
    yield "Z = AXB", lambda X: ip(D, A @ X @ B), A.T @ D @ B.T, X
    P, Q, D = g(m, n), g(n, q), g(m, q)
    yield "Z = PQ by P", lambda P: ip(D, P @ Q), D @ Q.T, P
    yield "Z = PQ by Q", lambda Q: ip(D, P @ Q), P.T @ D, Q
    D = g(n, m)
    yield "Z = X^T", lambda X: ip(D, X.T), D.T, P
    X, V, D = g(m, n), g(m, n), g(m, n)
    yield "Z = tanh(X)", lambda X: ip(D, np.tanh(X)), D * (1 - np.tanh(X) ** 2), X
    X0 = X + 0.01 * np.sign(X)  # away from the corner of ReLU
    yield "Z = relu(X)", lambda X: ip(D, np.maximum(X, 0)), D * (X0 > 0), X0
    yield "Z = X * V", lambda X: ip(D, X * V), D * V, X
    b = g(n)
    yield "Z = X + 1 b^T by b", lambda b: ip(D, X + b), D.sum(0), b
    D = g(n, n)
    yield "Z = X^-1", lambda X: ip(D, inv(X)), -inv(R).T @ D @ inv(R).T, R
    d, s = g(n), softmax(z)
    yield "Z = softmax(z)", lambda z: d @ softmax(z), s * d - s * (s @ d), z
    # the text, the exercises and the last row of the first table
    W, x, d = g(m, n), g(n), g(m)
    yield "layer by W", lambda W: d @ (W @ x), np.outer(d, x), W
    yield "layer by x", lambda x: d @ (W @ x), W.T @ d, x
    # x = tanh(u) comes from the layer below, whose own gradient is needed at u
    u = g(n)
    yield "layer below by u", lambda u: d @ (W @ np.tanh(u)), (W.T @ d) * (1 - np.tanh(u) ** 2), u
    X, D = g(q, n), g(q, m)
    yield "batch by W", lambda W: ip(D, X @ W.T), D.T @ X, W
    yield "batch by X", lambda X: ip(D, X @ W.T), D @ W, X
    Q, K, D = g(p, m), g(q, m), g(p, q)
    yield "QK^T by Q", lambda Q: ip(D, Q @ K.T), D @ K, Q
    yield "QK^T by K", lambda K: ip(D, Q @ K.T), D.T @ Q, K
    for name, y in (("one-hot", np.eye(n)[2]), ("smoothed", 0.9 * np.eye(n)[2] + 0.1 / n)):
        yield f"cross-entropy, {name}", lambda z: -y @ np.log(softmax(z)), softmax(z) - y, z
    X = g(m, n)
    G = 2 * inv(X @ X.T + 2 * np.eye(m)) @ X
    yield "log det(XX^T + cI)", lambda X: np.linalg.slogdet(X @ X.T + 2 * np.eye(m))[1], G, X
    data = g(9, n)
    C, T = data.T @ data / 9, g(n, n)
    T = T @ T.T + np.eye(n)
    f = lambda T: np.linalg.slogdet(T)[1] + np.trace(inv(T) @ C)
    yield "Gaussian by Sigma", f, inv(T) - inv(T) @ C @ inv(T), T
    lam = np.linalg.eigvals(inv(T) @ C).real
    assert np.isclose(f(T), np.linalg.slogdet(C)[1] + np.sum(lam - np.log(lam)))
    assert np.abs(inv(C) - inv(C) @ C @ inv(C)).max() < 1e-9 * np.abs(inv(C)).max() and f(C) < f(T)


def main(seeds):
    worst = {}
    for seed in range(seeds):
        r = np.random.default_rng(seed)
        for name, f, G, X in cases(r):
            assert G.shape == X.shape, name
            worst[name] = max(worst.get(name, 0), check(f, G, X))
        # the move itself, and the first-order rule for det near I
        G, A, M, B = (r.normal(size=s) for s in ((3, 5), (3, 4), (4, 2), (2, 5)))
        assert np.isclose(ip(G, A @ M @ B), ip(A.T @ G @ B.T, M))
        E = 1e-5 * r.normal(size=(5, 5))
        assert abs(np.linalg.det(np.eye(5) + E) - 1 - np.trace(E)) < 1e-8
    for name, e in worst.items():
        print(f"{e:.1e}  {name}")
    print(f"{len(worst)} formulas, {seeds} seeds, worst relative error {max(worst.values()):.1e}")
    assert max(worst.values()) < 1e-7
    # worked numbers in the text
    s = softmax(np.array([0, np.log(2), 0]))
    print("softmax", s, "gradient", s - np.eye(3)[1])
    A, E = np.array([[1.0, 4], [0, 2]]), np.array([[0.0, 1], [1, 0]])
    G = A.T
    print("symmetric X: true", ip(G, E), "sym", ip((G + G.T) / 2, E), "Cookbook (139)", ip(G + G.T - G * np.eye(2), E))


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 200)
