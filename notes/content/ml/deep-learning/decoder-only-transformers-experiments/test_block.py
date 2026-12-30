"""block.py with the weights of the trained NumPy model gives the NumPy model's output.

  python test_block.py --weights DIR --data input.txt
"""

import argparse
from pathlib import Path

import numpy as np
import torch

import decoder_lab as D
from block import Block
from lookahead import H, weights

ap = argparse.ArgumentParser()
ap.add_argument("--weights", required=True)
ap.add_argument("--data", default="input.txt")
a = ap.parse_args()
p = {k: torch.tensor(v, dtype=torch.float64) for k, v in weights(Path(a.weights) / "causal-s0.npz").items()}
_, val, _ = D.load(a.data)
ids = torch.tensor(val[:256].reshape(4, 64))
x = p["wte"][ids] + p["wpe"]
size = p["wte"].numel() + p["wpe"].numel() + p["lnf.g"].numel() + p["lnf.b"].numel()
names = {"ln1.weight": "ln1.g", "ln1.bias": "ln1.b", "attn.qkv.weight": "qkv.w", "attn.qkv.bias": "qkv.b",
         "attn.out.weight": "proj.w", "attn.out.bias": "proj.b", "ln2.weight": "ln2.g", "ln2.bias": "ln2.b",
         "mlp.0.weight": "fc.w", "mlp.0.bias": "fc.b", "mlp.2.weight": "out.w", "mlp.2.bias": "out.b"}
for l in range(2):
    b = Block(64, H).double()
    size += sum(w.numel() for w in b.parameters())
    # nn.Linear multiplies from the other side, so its matrices are transposed
    b.load_state_dict({to: p[f"{l}.{fr}"].T if fr.endswith(".w") else p[f"{l}.{fr}"] for to, fr in names.items()})
    x = b(x)
x = torch.nn.functional.layer_norm(x, (64,), p["lnf.g"], p["lnf.b"])
want, _ = D.forward({k: v.numpy() for k, v in p.items()}, ids.numpy(), H)
worst = float(np.abs((x @ p["wte"].T).detach().numpy() - want).max())
print("largest difference", worst, "parameters", size)
assert worst < 1e-10 and size == 108352
