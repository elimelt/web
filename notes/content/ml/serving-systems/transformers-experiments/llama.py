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


def forward(cfg, w, tokens, cache):
    """Run new tokens. Returns the scores for the next one."""
    H, KV = cfg["num_attention_heads"], cfg["num_key_value_heads"]
    eps, base = cfg["rms_norm_eps"], cfg["rope_theta"]
    old = len(cache[0][0]) if cache else 0
    pos = np.arange(old, old + len(tokens))
    ahead = np.arange(old + len(tokens)) > pos[:, None]

    x = w["model.embed_tokens.weight"][tokens]
    for i in range(cfg["num_hidden_layers"]):
        def mat(name, x):
            return x @ w[f"model.layers.{i}.{name}_proj.weight"].T

        def gain(name):
            return w[f"model.layers.{i}.{name}_layernorm.weight"]

        # Attention: the only place where tokens meet.
        y = norm(x, gain("input"), eps)
        q = mat("self_attn.q", y).reshape(len(x), H, -1)
        k = mat("self_attn.k", y).reshape(len(x), KV, -1)
        v = mat("self_attn.v", y).reshape(len(x), KV, -1)
        q, k = turn(q, pos, base), turn(k, pos, base)
        if old:
            k = np.concatenate([cache[i][0], k])
            v = np.concatenate([cache[i][1], v])
        cache[i:i + 1] = [(k, v)]
        k, v = (np.repeat(t, H // KV, axis=1) for t in (k, v))
        score = np.einsum("qhn,khn->hqk", q, k)
        score /= np.sqrt(q.shape[-1])
        score[:, ahead] = -np.inf
        y = np.einsum("hqk,khn->qhn", softmax(score), v)
        x = x + mat("self_attn.o", y.reshape(len(x), -1))

        # Feed-forward: each token on its own.
        y = norm(x, gain("post_attention"), eps)
        g, u = mat("mlp.gate", y), mat("mlp.up", y)
        x = x + mat("mlp.down", g / (1 + np.exp(-g)) * u)

    tied = cfg["tie_word_embeddings"]
    head = "model.embed_tokens" if tied else "lm_head"
    x = norm(x[-1], w["model.norm.weight"], eps)
    return x @ w[f"{head}.weight"].T
