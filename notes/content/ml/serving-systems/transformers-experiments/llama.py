"""A Llama-style model in NumPy.

cfg is the model's config.json, w its weights under their
published names, cache the K,V of the tokens already run.
"""
import numpy as np


def norm(x, gain, eps):
    size = np.sqrt((x * x).mean(-1, keepdims=True) + eps)
    return x / size * gain


def turn(x, pos, base):
    # x: tokens, heads, numbers. Number j pairs with j + half.
    half = x.shape[-1] // 2
    angle = pos[:, None, None] * base ** (-np.arange(half) / half)
    a, b = x[..., :half], x[..., half:]
    c, s = np.cos(angle), np.sin(angle)
    return np.concatenate([a * c - b * s, a * s + b * c], -1)


def softmax(x):
    e = np.exp(x - x.max(-1, keepdims=True))
    return e / e.sum(-1, keepdims=True)


def attention(cfg, mat, y, past):
    """y has a row for each new token, past the K,V so far."""
    H = cfg["num_attention_heads"]
    KV = cfg["num_key_value_heads"]
    new, old = len(y), len(past[0]) if past else 0
    q = mat("self_attn.q", y).reshape(new, H, -1)
    k = mat("self_attn.k", y).reshape(new, KV, -1)
    v = mat("self_attn.v", y).reshape(new, KV, -1)

    pos = np.arange(old, old + new)
    q = turn(q, pos, cfg["rope_theta"])
    k = turn(k, pos, cfg["rope_theta"])
    if past:
        k = np.concatenate([past[0], k])
        v = np.concatenate([past[1], v])
    kept = k, v

    k, v = (np.repeat(t, H // KV, axis=1) for t in kept)
    score = np.einsum("qhn,khn->hqk", q, k)
    score /= np.sqrt(q.shape[-1])
    ahead = np.arange(old + new) > pos[:, None]
    score[:, ahead] = -np.inf
    out = np.einsum("hqk,khn->qhn", softmax(score), v)
    return mat("self_attn.o", out.reshape(new, -1)), kept


def forward(cfg, w, tokens, cache):
    """Run new tokens. Returns the scores for the next one.

    cache is a list, empty before the first tokens.
    """
    eps = cfg["rms_norm_eps"]
    cache.extend([None] * (cfg["num_hidden_layers"] - len(cache)))
    x = w["model.embed_tokens.weight"][tokens]
    for i, past in enumerate(cache):
        def mat(name, x):
            return x @ w[f"model.layers.{i}.{name}_proj.weight"].T

        def gain(name):
            return w[f"model.layers.{i}.{name}_layernorm.weight"]

        y = norm(x, gain("input"), eps)
        y, cache[i] = attention(cfg, mat, y, past)
        x = x + y

        # Feed-forward: each token on its own.
        y = norm(x, gain("post_attention"), eps)
        g, u = mat("mlp.gate", y), mat("mlp.up", y)
        x = x + mat("mlp.down", g / (1 + np.exp(-g)) * u)

    tied = cfg["tie_word_embeddings"]
    head = "model.embed_tokens" if tied else "lm_head"
    x = norm(x[-1], w["model.norm.weight"], eps)
    return x @ w[f"{head}.weight"].T
