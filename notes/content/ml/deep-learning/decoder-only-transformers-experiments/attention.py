"""Causal self-attention for one head, and the same for one more letter."""
import numpy as np


def softmax(s):
    e = np.exp(s - s.max(-1, keepdims=True))
    return e / e.sum(-1, keepdims=True)


def attention(x, Wq, Wk, Wv):
    q = x @ Wq  # one row per letter, d_k wide
    k = x @ Wk
    v = x @ Wv
    score = q @ k.T / np.sqrt(k.shape[1])
    later = np.triu(np.ones(score.shape, bool), 1)
    score[later] = -np.inf
    return softmax(score) @ v


def one_more(x, Wq, Wk, Wv, K, V):
    # x is the newest letter; K and V hold the rows before it
    q = x @ Wq
    K = np.vstack([K, x @ Wk])
    V = np.vstack([V, x @ Wv])
    score = K @ q / np.sqrt(len(q))
    return softmax(score) @ V, K, V
