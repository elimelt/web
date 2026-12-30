"""stories260K (Karpathy) as a config and named weights, for llama.py.

The file is the one the prefix caching note loads: a 32-byte header, the
vocabulary, then the weights as 16-bit floats. Its queries and keys are laid
out as in Meta's code, where neighbouring numbers form a pair. Published
Hugging Face weights pair number j with number j + half, so the rows of the
two matrices are put in that order here.
"""
import json
import os
import struct

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PACKED = os.path.join(HERE, "../prefix-caching/stories260k.f16.bin")


def even_then_odd(m, heads):
    """Rows of m, head by head: numbers 0, 2, 4, ... and then 1, 3, 5, ..."""
    per = m.reshape(heads, -1, m.shape[-1])
    return np.concatenate([per[:, 0::2], per[:, 1::2]], 1).reshape(m.shape)


def load():
    raw = open(PACKED, "rb").read()
    d, ff, L, H, KV, V, length, n = struct.unpack("8I", raw[:32])
    pieces = json.loads(raw[32:32 + n])
    data = np.frombuffer(raw, np.float16, offset=32 + n + n % 2).astype(np.float32)
    cfg = dict(vocab_size=V, hidden_size=d, num_hidden_layers=L, num_attention_heads=H, num_key_value_heads=KV, intermediate_size=ff,
               max_position_embeddings=length, rope_theta=10000.0, rms_norm_eps=1e-5, tie_word_embeddings=True)
    hd = d // H
    parts = [("input_layernorm", (d,)), ("self_attn.q_proj", (H * hd, d)), ("self_attn.k_proj", (KV * hd, d)), ("self_attn.v_proj", (KV * hd, d)), ("self_attn.o_proj", (d, H * hd)),
             ("post_attention_layernorm", (d,)), ("mlp.gate_proj", (ff, d)), ("mlp.down_proj", (d, ff)), ("mlp.up_proj", (ff, d))]
    at = V * d
    w = {"model.embed_tokens.weight": data[:at].reshape(V, d)}
    for name, shape in parts:
        size = int(np.prod(shape))
        for i in range(L):
            m = data[at:at + size].reshape(shape)
            at += size
            if name in ("self_attn.q_proj", "self_attn.k_proj"):
                m = even_then_odd(m, H if "q_proj" in name else KV)
            w[f"model.layers.{i}.{name}.weight"] = m
    w["model.norm.weight"] = data[at:at + d]
    assert at + d == len(data)
    return cfg, w, pieces


def encode(pieces, text):
    """The tokenizer of llama2.c: letters, then the best merge until none is left."""
    ids = {p: i for i, (p, _) in reversed(list(enumerate(pieces)))}
    out = [1, ids[" "]] + [ids[c] for c in text]
    while True:
        found = [(pieces[m][1], -i, m) for i in range(len(out) - 1) if (m := ids.get(pieces[out[i]][0] + pieces[out[i + 1]][0])) is not None]
        if not found:
            return out
        _, i, m = max(found)
        out[-i:-i + 2] = [m]
