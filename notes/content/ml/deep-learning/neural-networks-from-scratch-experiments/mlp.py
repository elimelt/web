"""The two-layer MLP from the note, verbatim, plus the momentum step."""
import numpy as np


def relu(x):
    return np.maximum(x, 0.0)


def relu_grad(x):
    return (x > 0).astype(x.dtype)


def log_softmax(logits):
    shifted = logits - logits.max(axis=1, keepdims=True)
    return shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))


class MLP:
    def __init__(self, d_in, d_hidden, d_out, seed=0):
        rng = np.random.default_rng(seed)
        self.W1 = rng.normal(0.0, np.sqrt(2 / d_in), size=(d_hidden, d_in))
        self.b1 = np.zeros(d_hidden)
        self.W2 = rng.normal(0.0, np.sqrt(2 / d_hidden), size=(d_out, d_hidden))
        self.b2 = np.zeros(d_out)

    def forward(self, X):
        z1 = X @ self.W1.T + self.b1
        a1 = relu(z1)
        z2 = a1 @ self.W2.T + self.b2
        return log_softmax(z2), (z1, a1)

    def loss_and_grads(self, X, y):
        logp, (z1, a1) = self.forward(X)
        B = X.shape[0]
        loss = -logp[np.arange(B), y].mean()

        one_hot = np.zeros_like(logp)
        one_hot[np.arange(B), y] = 1.0
        dz2 = (np.exp(logp) - one_hot) / B
        dW2 = dz2.T @ a1
        db2 = dz2.sum(axis=0)

        da1 = dz2 @ self.W2
        dz1 = da1 * relu_grad(z1)
        dW1 = dz1.T @ X
        db1 = dz1.sum(axis=0)

        grads = {"W1": dW1, "b1": db1, "W2": dW2, "b2": db2}
        return loss, grads

    def step(self, grads, lr=1e-2):
        self.W1 -= lr * grads["W1"]
        self.b1 -= lr * grads["b1"]
        self.W2 -= lr * grads["W2"]
        self.b2 -= lr * grads["b2"]

    def step_momentum(self, grads, state, lr=1e-2, mu=0.9):
        for name in ("W1", "b1", "W2", "b2"):
            state[name] = mu * state.get(name, 0.0) - lr * grads[name]
            setattr(self, name, getattr(self, name) + state[name])
