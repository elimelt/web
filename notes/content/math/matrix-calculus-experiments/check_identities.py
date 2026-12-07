"""Checks every derivative identity in the matrix-calculus note.

Each identity's closed form is compared with JAX autodiff (jax.grad, jax.jacfwd)
and with central finite differences in float64, on random nonsymmetric,
non-square matrices, for several seeds. Prints one JSON object per identity with
the largest norm-wise relative error over the seeds.

    python -I check_identities.py [seeds] > identities.json
"""
import json
import sys

import jax

jax.config.update("jax_enable_x64", True)
import jax.numpy as jnp  # noqa: E402
import numpy as np  # noqa: E402

H = 1e-6


def fd_grad(f, X):
    """Central differences of a scalar f, one entry of X at a time."""
    X = np.asarray(X, dtype=np.float64)
    G = np.zeros_like(X)
    for idx in np.ndindex(X.shape):
        E = np.zeros_like(X)
        E[idx] = H
        G[idx] = (float(f(X + E)) - float(f(X - E))) / (2 * H)
    return G


def fd_jac(f, x):
    """Central-difference Jacobian of a vector f, numerator layout (m x n)."""
    x = np.asarray(x, dtype=np.float64)
    cols = []
    for j in range(x.size):
        e = np.zeros_like(x)
        e[j] = H
        cols.append((np.asarray(f(x + e)) - np.asarray(f(x - e))) / (2 * H))
    return np.stack(cols, axis=-1)


def rel(a, b):
    a, b = np.asarray(a, np.float64), np.asarray(b, np.float64)
    return float(np.linalg.norm(a - b) / max(np.linalg.norm(b), 1e-300))


def softmax(z):
    e = jnp.exp(z - jnp.max(z))
    return e / jnp.sum(e)


def cross_entropy(z, y):
    return -jnp.sum(y * (z - jax.scipy.special.logsumexp(z)))


def cases(rng):
    """Yields (name, closed_form, autodiff, finite_difference) for one seed."""
    n, m, p, B = 5, 3, 4, 6
    a, x = rng.normal(size=n), rng.normal(size=n)
    A = rng.normal(size=(m, n))
    S = rng.normal(size=(n, n))  # square, nonsymmetric
    X = rng.normal(size=(m, n))
    am, bn = rng.normal(size=m), rng.normal(size=n)
    Xsq = rng.normal(size=(n, n)) + n * np.eye(n)  # invertible, nonsymmetric
    b, c = rng.normal(size=m), rng.normal(size=n)

    f = lambda x: a @ x
    yield "a^T x", a, jax.grad(f)(x), fd_grad(f, x)
    f = lambda x: A @ x
    yield "A x (Jacobian)", A, jax.jacfwd(f)(x), fd_jac(f, x)
    f = lambda x: x @ S @ x
    yield "x^T A x", (S + S.T) @ x, jax.grad(f)(x), fd_grad(f, x)
    yield "x^T A x (Hessian)", S + S.T, jax.hessian(f)(x), fd_jac(jax.grad(f), x)
    f = lambda X: am @ X @ bn
    yield "a^T X b", np.outer(am, bn), jax.grad(f)(X), fd_grad(f, X)
    Ar = rng.normal(size=(n, n))
    f = lambda X: jnp.trace(Ar @ X)
    yield "tr(A X)", Ar.T, jax.grad(f)(Xsq), fd_grad(f, Xsq)
    f = lambda X: jnp.linalg.slogdet(X)[1]
    Xneg = Xsq.copy()
    Xneg[0] *= -1  # negative determinant: log|det| still applies
    for nm, M in (("log|det X|", Xsq), ("log|det X|, det < 0", Xneg)):
        yield nm, np.linalg.inv(M).T, jax.grad(f)(M), fd_grad(f, M)
    f = lambda X: c @ jnp.linalg.solve(X, c[::-1])
    Xi = np.linalg.inv(Xsq)
    yield "a^T X^-1 b", -Xi.T @ np.outer(c, c[::-1]) @ Xi.T, jax.grad(f)(Xsq), fd_grad(f, Xsq)
    # elementwise product of two maps u(x) = tanh(Ax), v(x) = (Cx)^2
    C = rng.normal(size=(m, n))
    u = lambda x: jnp.tanh(A @ x)
    v = lambda x: (C @ x) ** 2
    uv = lambda x: u(x) * v(x)
    Ju, Jv = jax.jacfwd(u)(x), jax.jacfwd(v)(x)
    closed = np.diag(np.asarray(v(x))) @ Ju + np.diag(np.asarray(u(x))) @ Jv
    yield "u(x) ⊙ v(x)", closed, jax.jacfwd(uv)(x), fd_jac(uv, x)
    for nm, phi, dphi in (
        ("tanh", jnp.tanh, lambda t: 1 - np.tanh(t) ** 2),
        ("sigmoid", jax.nn.sigmoid, lambda t: (s := 1 / (1 + np.exp(-t))) * (1 - s)),
        ("ReLU", jax.nn.relu, lambda t: (t > 0).astype(float)),
    ):
        yield f"elementwise {nm}", np.diag(dphi(x)), jax.jacfwd(phi)(x), fd_jac(phi, x)
    f = lambda x: jnp.sum((A @ x - b) ** 2)
    yield "||Ax - b||^2", 2 * A.T @ (A @ x - b), jax.grad(f)(x), fd_grad(f, x)
    yield "||Ax - b||^2 (Hessian)", 2 * A.T @ A, jax.hessian(f)(x), fd_jac(jax.grad(f), x)
    # affine layer z = W x + b under a nonlinear loss g(z) = sum(sin(z) * w)
    W, bb, w = rng.normal(size=(m, n)), rng.normal(size=m), rng.normal(size=m)
    g = lambda z: jnp.sum(jnp.sin(z) * w)
    z = W @ x + bb
    delta = np.cos(z) * w
    yield "affine dL/dW", np.outer(delta, x), jax.grad(lambda W: g(W @ x + bb))(W), fd_grad(lambda W: g(W @ x + bb), W)
    yield "affine dL/dx", W.T @ delta, jax.grad(lambda x: g(W @ x + bb))(x), fd_grad(lambda x: g(W @ x + bb), x)
    yield "affine dL/db", delta, jax.grad(lambda b: g(W @ x + b))(bb), fd_grad(lambda b: g(W @ x + b), bb)
    # batched rows: Z = X W^T + b, X is B x n
    Xb = rng.normal(size=(B, n))
    gb = lambda Z: jnp.sum(jnp.sin(Z) * w)
    Delta = np.cos(Xb @ W.T + bb) * w
    yield "batched dL/dW", Delta.T @ Xb, jax.grad(lambda W: gb(Xb @ W.T + bb))(W), fd_grad(lambda W: gb(Xb @ W.T + bb), W)
    yield "batched dL/dX", Delta @ W, jax.grad(lambda X: gb(X @ W.T + bb))(Xb), fd_grad(lambda X: gb(X @ W.T + bb), Xb)
    yield "batched dL/db", Delta.sum(0), jax.grad(lambda b: gb(Xb @ W.T + b))(bb), fd_grad(lambda b: gb(Xb @ W.T + b), bb)
    # softmax and cross-entropy
    zz = rng.normal(size=p) * 2
    s = np.asarray(softmax(zz))
    yield "softmax Jacobian", np.diag(s) - np.outer(s, s), jax.jacfwd(softmax)(zz), fd_jac(softmax, zz)
    k = rng.integers(p)
    onehot = np.eye(p)[k]
    smooth = 0.9 * onehot + 0.1 / p
    for nm, y in (("cross-entropy, one-hot", onehot), ("cross-entropy, label-smoothed", smooth)):
        f = lambda z, y=y: cross_entropy(z, y)
        yield nm, s - y, jax.grad(f)(zz), fd_grad(f, zz)
    # symmetric argument: f(X) = tr(A X) restricted to symmetric X
    G = Ar.T
    E = rng.normal(size=(n, n))
    E = E + E.T  # symmetric direction
    Xs = Xsq + Xsq.T
    f = lambda X: jnp.trace(Ar @ X)
    dd = (float(f(Xs + H * E)) - float(f(Xs - H * E))) / (2 * H)
    sym = (G + G.T) / 2
    yield "symmetric X: <sym(G), E>", np.sum(sym * E), None, dd
    wrong = G + G.T - np.diag(np.diag(G))
    yield "symmetric X: <G + G^T - G∘I, E> (expected to fail)", np.sum(wrong * E), None, dd


def main():
    seeds = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    worst = {}
    for seed in range(seeds):
        rng = np.random.default_rng(seed)
        for name, closed, ad, fd in cases(rng):
            e_ad = None if ad is None else rel(closed, ad)
            e_fd = rel(closed, fd)
            w = worst.setdefault(name, [None if ad is None else 0.0, 0.0])
            w[0] = None if e_ad is None else max(w[0], e_ad)
            w[1] = max(w[1], e_fd)
    # worked softmax example from the note: z = (0, ln 2, 0), target class 2
    z = jnp.array([0.0, np.log(2.0), 0.0])
    y = jnp.array([0.0, 1.0, 0.0])
    ex = {"s": np.asarray(softmax(z)).tolist(), "L": float(cross_entropy(z, y)),
          "grad": np.asarray(jax.grad(cross_entropy)(z, y)).tolist()}
    for name, (e_ad, e_fd) in worst.items():
        print(json.dumps({"identity": name, "seeds": seeds, "max_rel_err_vs_autodiff": e_ad, "max_rel_err_vs_fd": e_fd}, ensure_ascii=False))
    print(json.dumps({"worked_example": ex, "jax": jax.__version__, "numpy": np.__version__}))


if __name__ == "__main__":
    main()
