"""How much a further GPU still adds to tensor parallelism: the note's last table.

Forward pass of one Llama 3 layer at 8,192 tokens (formula and sizes from ratio.py),
at 55% of peak on the matrices and with full links. One tensor-parallel group of 16 H100s
fills two 8-GPU machines. Its rings can leave a machine through all 8 adapters, 8 x 50 GB/s,
so the slowest place a byte passes is 400 GB/s and not one adapter's 50 GB/s.
"""

import contextlib
import io
import json
import os

with contextlib.redirect_stdout(io.StringIO()):
    from ratio import GPUS, MODELS, ratio

M, ACHIEVED = MODELS["Llama 3 70B"], 0.55
for model, m in MODELS.items():
    for name, g in GPUS.items():
        for t in (2, 4, 8, 16):
            link = g["nvlink"] if t <= 8 or "GB200" in name else min(g["nvlink"], 8 * g["nic"])
            for eff in (ACHIEVED, 1.0):
                r = ratio(m, g["F"] * eff, link, t)
                # A whole step computes 3 forward passes' worth and sends 4 + 4 or 4 + 6 units.
                step = [t * 3 * r / (3 * r + (4 + back) / 4) for back in (4, 6)]
                print(f"{model} {name:16s} t={t:2d} at {eff:.0%} of peak: compute/send {r:5.2f}, sending {1 / (1 + r):5.1%} of the time, "
                      f"worth {t / (1 + 1 / r):5.2f} GPUs forward, {step[0]:5.2f} or {step[1]:5.2f} over a step, "
                      f"sending {1 - step[0] / t:.0%} or {1 - step[1] / t:.0%} of it")
t = 8
unit = (t - 1) / t * M["s"] * M["h"] * 2
print(f"one unit, b=1, t=8: {unit / 2**20:.0f} MiB; a layer sends {8 * unit / 2**20:.0f} MiB, or {10 * unit / 2**20:.0f} MiB with Megatron's second gather")
V, T = 128_000, 8192
print(f"logits of {T} tokens: gathered {(t - 1) / t * T * V * 4 / 1e9:.2f} GB, three AllReduces {3 * 2 * (t - 1) / t * T * 4:.0f} bytes, {V / 6:.0f} times fewer")

# Activations kept for the MLP's backward pass, in units of b*s*h numbers. One process keeps 10:
# LayerNorm's input and X, one each, and GeLU's input and output, four each.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results.json")) as fh:
    saved = json.load(fh)["saved_activation_bytes"]
KEPT = {"tp": lambda t: 2 + 8 / t, "sp_save_gathered": lambda t: 1 + 9 / t, "sp": lambda t: 10 / t}
for mode, kept in KEPT.items():
    for t in (2, 4):
        counted = saved[f"t{t}"][mode]["mlp"] / saved[f"t{t}"]["reference"]["mlp"]
        assert abs(counted - kept(t) / 10) < 0.005
    print(f"{mode}: kept for the MLP on 4 GPUs {kept(4) / 10:.1%}, on 8 GPUs {kept(8) / 10:.1%}")
