"""The forward pass of a 300-100-3 network, for one text and for a batch."""
import numpy as np


def relu(z):
    return np.maximum(z, 0)


def softmax(z):
    e = np.exp(z - z.max(-1, keepdims=True))
    return e / e.sum(-1, keepdims=True)


def forward(x, W, b, g):
    a = x
    for l in range(1, len(W)):
        a = g[l](W[l] @ a + b[l])
    return a


def forward_batch(X, W, b, g):
    # one text per row, so each product is transposed
    A = X
    for l in range(1, len(W)):
        A = g[l](A @ W[l].T + b[l])
    return A


if __name__ == "__main__":
    n = [300, 100, 3]
    r = np.random.default_rng(0)
    # index 0 is unused: layers count from 1
    W = [None] + [r.normal(size=(n[l], n[l - 1])) for l in (1, 2)]
    b = [None] + [r.normal(size=n[l]) for l in (1, 2)]
    g = [None, relu, softmax]
    X = r.normal(size=(8, 300))
    one = np.stack([forward(x, W, b, g) for x in X])
    assert one.shape == (8, 3)
    assert np.allclose(one, forward_batch(X, W, b, g))
    assert np.allclose(one.sum(1), 1)
    numbers = sum(W[l].size + b[l].size for l in (1, 2))
    assert numbers == 30_403
    # the bias as a column of W, fed by a constant 1
    x = X[0]
    wide = np.column_stack([b[1], W[1]])
    assert np.allclose(wide @ np.r_[1, x], W[1] @ x + b[1])
    print(numbers, "numbers;", (900 + 1) * 100 + 101 * 3, "for three words side by side")
