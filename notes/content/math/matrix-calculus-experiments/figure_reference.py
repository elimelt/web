"""Writes the reference fixture for the autodiff-modes figure's tests.

For several random two-layer networks (x in R^4, tanh hidden layer of 3
units, 3 classes), JAX computes the Jacobians d L/dx and d z/dx with jacfwd and
jacrev, and the gradient of L with respect to every weight and bias. The
figure's model must reproduce them from its own JVP and VJP rules.

    python -I figure_reference.py > ../../../quartz-site/plugins/mdx/test/autodiff-modes.fixture.json
"""
import json

import jax

jax.config.update("jax_enable_x64", True)
import jax.numpy as jnp  # noqa: E402
import numpy as np  # noqa: E402


def logits(p, x):
    return p["W2"] @ jnp.tanh(p["W1"] @ x + p["b1"]) + p["b2"]


def loss(p, x, k):
    z = logits(p, x)
    return jax.scipy.special.logsumexp(z) - z[k]


cases = []
for seed in range(6):
    rng = np.random.default_rng(seed)
    scale = 1.0 + seed  # later cases saturate tanh more
    p = {"W1": rng.normal(size=(3, 4)) * 0.7 * scale, "b1": rng.normal(size=3) * 0.3,
         "W2": rng.normal(size=(3, 3)) * 1.2, "b2": rng.normal(size=3) * 0.3}
    x = rng.normal(size=4)
    k = int(rng.integers(3))
    dz_fwd = jax.jacfwd(lambda x: logits(p, x))(x)
    dz_rev = jax.jacrev(lambda x: logits(p, x))(x)
    dL_fwd = jax.jacfwd(lambda x: loss(p, x, k))(x)
    dL_rev = jax.grad(lambda x: loss(p, x, k))(x)
    assert np.allclose(dz_fwd, dz_rev, rtol=1e-13, atol=1e-15) and np.allclose(dL_fwd, dL_rev, rtol=1e-13, atol=1e-15)
    g = jax.grad(loss)(p, x, k)
    cases.append({
        "net": {key: np.asarray(v).tolist() for key, v in p.items()} | {"x": x.tolist(), "k": k},
        "L": float(loss(p, x, k)),
        "z": np.asarray(logits(p, x)).tolist(),
        "dz_dx": np.asarray(dz_rev).tolist(),
        "dL_dx": np.asarray(dL_rev).tolist(),
        "grad": {key: np.asarray(v).tolist() for key, v in g.items()},
    })
print(json.dumps({"generator": "figure_reference.py", "jax": jax.__version__, "cases": cases}))
