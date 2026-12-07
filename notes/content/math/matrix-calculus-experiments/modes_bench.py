"""Measures forward-mode and reverse-mode cost in JAX on this machine.

Part "jac": the full Jacobian of f: R^n -> R^m,
    f(x) = W3 tanh(W2 tanh(W1 x)),  hidden width 512,
computed four ways: n sequential JVPs or m sequential VJPs (lax.map over the
basis vectors, so XLA runs one pass per vector), and jax.jacfwd / jax.jacrev
(vmap over the basis, so the passes become matrix-matrix products). Sweeps
n with m = 1 and m with n = 1.

Part "mlp": a scalar loss of a 784-1024-1024-10 tanh MLP with softmax
cross-entropy on a batch of 128, timing the loss, the loss and its gradient
(reverse mode), one JVP in a random parameter direction (forward mode) and
one Hessian-vector product (forward-over-reverse).

Every timing is the median of REPEATS timed loops, each long enough to take
at least 20 ms. Prints one JSON object per measurement.

Part "residuals": the arrays that jax.vjp stores for the backward pass of a
depth-d tanh chain (batch 256, width 512), counted from the pullback's leaves.

    python -I modes_bench.py jac|mlp RUN_ID > out.jsonl
    python -I modes_bench.py residuals > residuals.jsonl
"""
import json
import os
import sys
import time

import jax
import jax.numpy as jnp
import numpy as np

REPEATS = 9
H = 512
SIZES = [1, 4, 16, 64, 256, 1024]


def timeit(fn, *args):
    out = fn(*args)
    jax.block_until_ready(out)
    for _ in range(2):
        jax.block_until_ready(fn(*args))
    # calibrate the loop length to about 20 ms
    k, t = 1, 0.0
    while True:
        t0 = time.perf_counter()
        for _ in range(k):
            out = fn(*args)
        jax.block_until_ready(out)
        t = time.perf_counter() - t0
        if t > 0.02:
            break
        k *= 2
    samples = []
    for _ in range(REPEATS):
        t0 = time.perf_counter()
        for _ in range(k):
            out = fn(*args)
        jax.block_until_ready(out)
        samples.append((time.perf_counter() - t0) / k)
    return float(np.median(samples)), float(min(samples)), float(max(samples))


def mlp_fn(n, m, key):
    k1, k2, k3 = jax.random.split(key, 3)
    W1 = jax.random.normal(k1, (H, n)) / np.sqrt(n)
    W2 = jax.random.normal(k2, (H, H)) / np.sqrt(H)
    W3 = jax.random.normal(k3, (m, H)) / np.sqrt(H)
    return lambda x: W3 @ jnp.tanh(W2 @ jnp.tanh(W1 @ x))


def jac_part(run):
    key = jax.random.PRNGKey(run)
    for sweep, pairs in (("m=1", [(n, 1) for n in SIZES]), ("n=1", [(1, m) for m in SIZES])):
        for n, m in pairs:
            f = mlp_fn(n, m, key)
            x = jax.random.normal(jax.random.PRNGKey(100 + run), (n,))
            In, Im = jnp.eye(n), jnp.eye(m)

            def seq_fwd(x):
                return jax.lax.map(lambda v: jax.jvp(f, (x,), (v,))[1], In).T

            def seq_rev(x):
                _, pull = jax.vjp(f, x)
                return jax.lax.map(lambda u: pull(u)[0], Im)

            fns = {
                "f": jax.jit(f),
                "seq_fwd": jax.jit(seq_fwd),
                "seq_rev": jax.jit(seq_rev),
                "jacfwd": jax.jit(jax.jacfwd(f)),
                "jacrev": jax.jit(jax.jacrev(f)),
            }
            ref = np.asarray(fns["jacrev"](x))
            for name, fn in fns.items():
                if name != "f":
                    err = float(np.max(np.abs(np.asarray(fn(x)) - ref)) / np.max(np.abs(ref)))
                else:
                    err = 0.0
                med, lo, hi = timeit(fn, x)
                print(json.dumps({"part": "jac", "run": run, "sweep": sweep, "n": n, "m": m, "method": name,
                                  "median_s": med, "min_s": lo, "max_s": hi, "max_rel_diff_vs_jacrev": err}), flush=True)


def mlp_part(run):
    key = jax.random.PRNGKey(run)
    sizes = [784, 1024, 1024, 10]
    keys = jax.random.split(key, len(sizes) + 2)
    params = [(jax.random.normal(keys[i], (sizes[i + 1], sizes[i])) / np.sqrt(sizes[i]), jnp.zeros(sizes[i + 1]))
              for i in range(len(sizes) - 1)]
    X = jax.random.normal(keys[-2], (128, 784))
    y = jax.random.randint(keys[-1], (128,), 0, 10)

    def loss(params):
        h = X
        for i, (W, b) in enumerate(params):
            h = h @ W.T + b
            if i < len(params) - 1:
                h = jnp.tanh(h)
        logp = jax.nn.log_softmax(h)
        return -jnp.mean(jnp.take_along_axis(logp, y[:, None], axis=1))

    v = jax.tree_util.tree_map(lambda p: jax.random.normal(jax.random.PRNGKey(7), p.shape), params)
    n_params = sum(p.size for p in jax.tree_util.tree_leaves(params))
    fns = {
        "loss": jax.jit(loss),
        "value_and_grad": jax.jit(jax.value_and_grad(loss)),
        "jvp": jax.jit(lambda p, v: jax.jvp(loss, (p,), (v,))),
        "hvp": jax.jit(lambda p, v: jax.jvp(jax.grad(loss), (p,), (v,))[1]),
    }
    for name, fn in fns.items():
        args = (params,) if name in ("loss", "value_and_grad") else (params, v)
        med, lo, hi = timeit(fn, *args)
        print(json.dumps({"part": "mlp", "run": run, "method": name, "n_params": int(n_params),
                          "median_s": med, "min_s": lo, "max_s": hi}), flush=True)


def residual_part():
    """Bytes of the arrays jax.vjp keeps for the backward pass of a tanh chain."""
    B, Wd = 256, 512
    for depth in (2, 4, 8, 16, 32):
        Ws = [jax.random.normal(jax.random.PRNGKey(i), (Wd, Wd)) / np.sqrt(Wd) for i in range(depth)]
        X = jax.random.normal(jax.random.PRNGKey(99), (B, Wd))

        def loss(Ws):
            h = X
            for W in Ws:
                h = jnp.tanh(h @ W)
            return jnp.mean(h ** 2)

        _, pull = jax.vjp(loss, Ws)
        leaves = [x for x in jax.tree_util.tree_leaves(pull) if hasattr(x, "nbytes")]
        acts = [x for x in leaves if x.shape == (B, Wd)]  # B != Wd, so shapes tell them apart
        weights = [x for x in leaves if x.shape == (Wd, Wd)]
        print(json.dumps({"part": "residuals", "depth": depth, "batch": B, "width": Wd,
                          "arrays": len(leaves), "activation_arrays": len(acts), "weight_arrays": len(weights),
                          "activation_bytes_total": int(sum(x.nbytes for x in acts)),
                          "other_bytes": int(sum(x.nbytes for x in leaves) - sum(x.nbytes for x in acts + weights)),
                          "activation_bytes": B * Wd * 4}), flush=True)


if __name__ == "__main__":
    part = sys.argv[1]
    run = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    print(json.dumps({"meta": True, "jax": jax.__version__, "numpy": np.__version__,
                      "devices": [str(d) for d in jax.devices()], "xla_flags": os.environ.get("XLA_FLAGS", ""),
                      "affinity": sorted(os.sched_getaffinity(0))}), flush=True)
    {"jac": lambda: jac_part(run), "mlp": lambda: mlp_part(run), "residuals": residual_part}[part]()
