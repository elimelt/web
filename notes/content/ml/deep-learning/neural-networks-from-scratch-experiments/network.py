"""A network with one hidden layer, and its backward pass by hand."""
import numpy as np


def forward(p, X):
    z1 = X @ p["W1"].T + p["b1"]
    a1 = np.maximum(z1, 0)
    z2 = a1 @ p["W2"].T + p["b2"]
    z2 = z2 - z2.max(axis=1, keepdims=True)
    total = np.exp(z2).sum(axis=1, keepdims=True)
    return z1, a1, z2 - np.log(total)


def loss(p, X, y):
    logp = forward(p, X)[2]
    return -logp[np.arange(len(y)), y].mean()


def backward(p, X, y):
    z1, a1, logp = forward(p, X)
    target = np.eye(logp.shape[1])[y]
    P = np.exp(logp)
    d2 = P - target
    d2 = d2 / len(y)
    d1 = d2 @ p["W2"]
    return {
        "W2": d2.T @ a1,
        "b2": d2.sum(axis=0),
        "W1": d1.T @ X,
        "b1": d1.sum(axis=0),
    }


def step(p, g, rate):
    for name in p:
        p[name] = p[name] - rate * g[name]
