"""Reference for the RoPE offset figure's test: Hugging Face's rotary code
(LlamaRotaryEmbedding's inv_freq and cos/sin, rotate_half and
apply_rotary_pos_emb from transformers/models/llama/modeling_llama.py)
transcribed line for line into NumPy, applied to random query and key
vectors at random positions. Writes rope-offset.fixture.json.

Run from this directory: python3 -I rope-offset.gen.py
"""
import json, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
dim, base = 64, 10000.0

inv_freq = 1.0 / (base ** (np.arange(0, dim, 2, dtype=np.int64).astype(np.float64) / dim))


def cos_sin(position_ids):
    freqs = np.outer(np.asarray(position_ids, dtype=np.float64), inv_freq)
    emb = np.concatenate((freqs, freqs), axis=-1)
    return np.cos(emb), np.sin(emb)


def rotate_half(x):
    x1 = x[..., : x.shape[-1] // 2]
    x2 = x[..., x.shape[-1] // 2:]
    return np.concatenate((-x2, x1), axis=-1)


def apply_rotary_pos_emb(q, k, cos, sin):
    q_embed = (q * cos) + (rotate_half(q) * sin)
    k_embed = (k * cos) + (rotate_half(k) * sin)
    return q_embed, k_embed


rng = np.random.default_rng(64)
cases = []
for _ in range(6):
    q = rng.standard_normal(dim)
    k = rng.standard_normal(dim)
    m, n = (int(x) for x in rng.integers(0, 4096, size=2))
    cos, sin = cos_sin([m, n])
    q_rot, _ = apply_rotary_pos_emb(q, q, cos[0], sin[0])
    _, k_rot = apply_rotary_pos_emb(k, k, cos[1], sin[1])
    cases.append({
        "q": q.round(12).tolist(), "k": k.round(12).tolist(), "m": m, "n": n,
        "q_rot": q_rot.round(12).tolist(), "k_rot": k_rot.round(12).tolist(), "score": float(q_rot @ k_rot),
    })
json.dump({"inv_freq": inv_freq.tolist(), "cases": cases}, open(os.path.join(HERE, "rope-offset.fixture.json"), "w"))
print("wrote", len(cases), "cases")
