"""How much a further GPU still adds to tensor parallelism: the note's last table.

Forward pass of one Llama 3 70B layer at 8,192 tokens (formula and sizes from ratio.py),
at 55% of peak on the matrices and with full links. One tensor-parallel group of 16 H100s
fills two 8-GPU servers. Its rings can leave a server through all 8 adapters, 8 x 50 GB/s,
so the slowest place a byte passes is 400 GB/s and not one adapter's 50 GB/s.
"""

import contextlib
import io

with contextlib.redirect_stdout(io.StringIO()):
    from ratio import GPUS, MODELS, ratio

M, ACHIEVED = MODELS["Llama 3 70B"], 0.55
for name, g in GPUS.items():
    for t in (2, 4, 8, 16):
        link = g["nvlink"] if t <= 8 or "GB200" in name else min(g["nvlink"], 8 * g["nic"])
        for eff in (ACHIEVED, 1.0):
            r = ratio(M, g["F"] * eff, link, t)
            print(f"{name:16s} t={t:2d} at {eff:.0%} of peak: compute/send {r:5.2f}, sending {1 / (1 + r):5.1%} of the time, worth {t / (1 + 1 / r):5.2f} GPUs")
t = 8
unit = (t - 1) / t * M["s"] * M["h"] * 2
print(f"one unit, b=1, t=8: {unit / 2**20:.0f} MiB; a layer sends {8 * unit / 2**20:.0f} MiB, or {10 * unit / 2**20:.0f} MiB with Megatron's second gather")
V, T = 128_000, 8192
print(f"logits of {T} tokens: gathered {(t - 1) / t * T * V * 4 / 1e9:.2f} GB, three AllReduces {3 * 2 * (t - 1) / t * T * 4:.0f} bytes, {V / 6:.0f} times fewer")
