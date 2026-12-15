"""Compute-to-communication ratio of one tensor-parallel transformer layer.

Forward FLOPs per GPU of one layer: (2 * P_layer * b * s + 4 * b * s^2 * h) / t,
with P_layer the layer's matrix parameters (the 4 * b * s^2 * h term is
Q K^T and P V without causal skipping). Forward communication: two
AllReduces of b * s * h BF16 elements; a ring AllReduce sends
2 (t - 1) / t of the message per GPU, so the time is
2 * 2 (t - 1) / t * 2 b s h / B with B the per-direction link bandwidth.
The ratio is R = B (P_layer / h + 2 s) / (4 F (t - 1)), independent of b.
Peak numbers only; achieved FLOP/s and bus bandwidth are both lower.
"""

import json
import sys

GPUS = {
    # dense BF16 FLOP/s (half the with-sparsity datasheet value), NVLink per direction, NIC per direction
    "H100 SXM": dict(F=1979e12 / 2, nvlink=900e9 / 2, nic=400e9 / 8),
    "GB200 (per GPU)": dict(F=10e15 / 2 / 2, nvlink=1.8e12 / 2, nic=400e9 / 8),
}
MODELS = {
    # Llama 3 (Table 3 of the Llama 3 paper): h, FFN, heads, KV heads; SwiGLU MLP (3 matrices)
    "Llama 3 70B": dict(h=8192, ffn=28672, H=64, KV=8, s=8192),
    "Llama 3 405B": dict(h=16384, ffn=53248, H=128, KV=8, s=8192),
}


def p_layer(m):
    h, d = m["h"], m["h"] // m["H"]
    attn = h * h * 2 + 2 * h * m["KV"] * d  # Wq, Wo, Wk, Wv
    return attn + 3 * h * m["ffn"]


def ratio(m, F, B, t):
    return B * (p_layer(m) / m["h"] + 2 * m["s"]) / (4 * F * (t - 1))


out = {}
for gname, g in GPUS.items():
    for mname, m in MODELS.items():
        key = f"{mname} on {gname}"
        rows = {}
        for t in (2, 4, 8, 16, 32, 64, 72):
            link = "nvlink" if (t <= 8 or (t <= 72 and "GB200" in gname)) else "nic"
            r = ratio(m, g["F"], g[link], t)
            rows[t] = dict(link=link, R=r, comm_share_no_overlap=1 / (1 + r))
        # largest t at which the forward compute still covers the communication on NVLink
        t_eq = 1 + g["nvlink"] * (p_layer(m) / m["h"] + 2 * m["s"]) / (4 * g["F"])
        out[key] = dict(P_layer_over_h2=p_layer(m) / m["h"] ** 2, rows=rows, t_break_even_nvlink=t_eq)
json.dump(out, sys.stdout, indent=1)
