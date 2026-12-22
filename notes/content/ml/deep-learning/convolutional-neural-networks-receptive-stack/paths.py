"""Reference for the ReceptiveStack figure's tests.

Builds each stack as a product of dense matrices, one per layer, that apply a
2D all-ones kernel (with stride and dilation, no padding) to a flattened
image. For a linear network the gradient of output unit u with respect to the
input is row u of that product, which is what autodiff would return; with
all-ones weights it counts the paths from each pixel to the unit.

Run:  python3 paths.py ../../../quartz-site/plugins/mdx/test/receptive-stack.fixture.json
"""
import json
import sys

import numpy as np

SIZE = 21  # input side; small enough for dense matrices

CASES = [
    ("c3,c3", [(3, 1, 1), (3, 1, 1)]),
    ("c3,c3,p2/2,c3", [(3, 1, 1), (3, 1, 1), (2, 2, 1), (3, 1, 1)]),
    ("c3d2,c3d2,c3d2", [(3, 1, 2), (3, 1, 2), (3, 1, 2)]),
    ("c3d1,c3d2,c3d4", [(3, 1, 1), (3, 1, 2), (3, 1, 4)]),
    ("c5/2,c3/2,c3", [(5, 2, 1), (3, 2, 1), (3, 1, 1)]),
    ("c7/3,c2d3", [(7, 3, 1), (2, 1, 3)]),
]


def layer_matrix(n_in, k, s, d):
    """Dense (n_out^2 x n_in^2) matrix of a 2D all-ones k x k conv."""
    span = d * (k - 1) + 1
    n_out = (n_in - span) // s + 1
    m = np.zeros((n_out * n_out, n_in * n_in), dtype=np.int64)
    for oy in range(n_out):
        for ox in range(n_out):
            for ty in range(k):
                for tx in range(k):
                    iy, ix = s * oy + d * ty, s * ox + d * tx
                    m[oy * n_out + ox, iy * n_in + ix] += 1
    return m, n_out


out = []
for text, layers in CASES:
    n = SIZE
    total = np.eye(SIZE * SIZE, dtype=np.int64)
    for k, s, d in layers:
        m, n = layer_matrix(n, k, s, d)
        total = m @ total
    units = sorted({(0, 0), (n // 2, n // 2), (n - 1, max(0, n - 2))})
    grads = []
    for ux, uy in units:
        g = total[uy * n + ux].reshape(SIZE, SIZE)  # g[y, x]
        grads.append(dict(ux=ux, uy=uy, grad=g.tolist()))
    out.append(dict(stack=text, size=SIZE, n_out=n, units=grads))

json.dump(out, open(sys.argv[1], "w"))
print("wrote", sys.argv[1], len(out), "stacks")
