"""Tally of FLOPs and elements for the figure that joins the kernels of a layer.

Each operator of a Llama 2 7B decoder layer (d = 4096, head dimension 128,
feed-forward 11008) is written out by hand as element counts read and written,
where the figure's model.ts derives them from sets of tensors. The same is done
for the usual five kernels, with each norm, rotation, activation and residual
add joined to the matrix product beside it. Writes the test's reference:

  python3 make_seams.py > ../../../../src/figures/ml/gpu-programming/optimizing-gpu-kernels/kernel-seams/tally.json
"""


import json

d, dh, f = 4096, 128, 11008


def ops(phase, B, L):
    T = B if phase == "decode" else B * L
    cache = 2 * B * L * d if phase == "decode" else 0
    pairs = B * (L + 1) if phase == "decode" else B * L * (L + 1) // 2
    # name: (flops, elements read, elements written)
    return {
        "norm1": (4 * T * d, T * d + d, T * d),
        "qkv": (6 * T * d * d, T * d + 3 * d * d, 3 * T * d),
        "rope": (6 * T * d, 2 * T * d + T * dh, 2 * T * d),
        "attn": (4 * d * pairs, 3 * T * d + cache, T * d),
        "oproj": (2 * T * d * d, T * d + d * d, T * d),
        "res1": (T * d, 2 * T * d, T * d),
        "norm2": (4 * T * d, T * d + d, T * d),
        "gateup": (4 * T * d * f, T * d + 2 * d * f, 2 * T * f),
        "silu": (4 * T * f, 2 * T * f, T * f),
        "down": (2 * T * f * d, T * f + f * d, T * d),
        "res2": (T * d, 2 * T * d, T * d),
    }


def common(phase, B, L):
    """Kernels of RMSNorm+QKV+RoPE, attention, O+residual, RMSNorm+gate/up+SiLU, down+residual."""
    T = B if phase == "decode" else B * L
    o = ops(phase, B, L)
    fl = lambda *names: sum(o[n][0] for n in names)
    return [
        # reads x, g1, Wqkv, rope tables; writes Q (rotated), K (rotated, cached), V (cached)
        (fl("norm1", "qkv", "rope"), T * d + d + 3 * d * d + T * dh + 3 * T * d),
        (fl("attn"), o["attn"][1] + o["attn"][2]),
        # reads attention output, Wo, x; writes the residual stream
        (fl("oproj", "res1"), T * d + d * d + T * d + T * d),
        # reads the residual stream, g2, Wgu; writes the activation
        (fl("norm2", "gateup", "silu"), T * d + d + 2 * d * f + T * f),
        # reads the activation, Wd, the residual stream; writes the layer output
        (fl("down", "res2"), T * f + f * d + T * d + T * d),
    ]


if __name__ == "__main__":
    configs = [(p, B, L) for p in ("decode", "prefill") for B in (1, 8, 64) for L in (128, 1024, 4096)]
    out = []
    for p, B, L in configs:
        o = ops(p, B, L)
        out.append({
            "phase": p, "batch": B, "len": L,
            "ops": [[n, fl, r + w] for n, (fl, r, w) in o.items()],
            "common": common(p, B, L),
        })
    print(json.dumps(out))
