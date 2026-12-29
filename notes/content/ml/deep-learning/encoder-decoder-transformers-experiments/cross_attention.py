import numpy as np


def softmax(x):
    e = np.exp(x - x.max(axis=-1, keepdims=True))
    return e / e.sum(axis=-1, keepdims=True)


def attend(writing, reading, Wq, Wk, Wv):
    # writing: (11, d), one row per letter of the answer
    # reading: (16, d), one row per letter of the source
    q = writing @ Wq
    k = reading @ Wk
    v = reading @ Wv
    scores = q @ k.T / np.sqrt(q.shape[-1])
    # weights: (11, 16), and each row adds up to 1
    weights = softmax(scores)
    return weights @ v, weights
