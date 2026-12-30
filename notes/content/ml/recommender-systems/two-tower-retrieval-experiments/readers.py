"""Does the best b depend on the reader? Hit rate at 50 for quarters of the readers, by
how popular the books they had liked are and by how many they had liked.

  python readers.py ratings.csv models/ name [name ...]    (hits are averaged over the models)
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt
from dial import B, prepare, sweep

data = tt.load(sys.argv[1])
d = prepare(data)
n = np.bincount(data["train_u"], minlength=data["n_users"])
mean = np.bincount(data["train_u"], d["log_p"][data["train_i"]], data["n_users"]) / np.maximum(n, 1)
hit = 0
for name in sys.argv[3:]:
    z = np.load(Path(sys.argv[2]) / f"{name}.npz")
    hit = hit + (sweep(d, z["U"], z["V"], every=99)[0] <= 50) / len(sys.argv[3:])
for label, v in (("mean log p of the books liked", mean[d["users"]]), ("books liked", n[d["users"]])):
    edges = np.quantile(v, [0, 0.25, 0.5, 0.75, 1])
    for lo, hi in zip(edges[:-1], edges[1:]):
        h = hit[(v >= lo) & (v <= hi)].mean(0)
        print(f"{label} {lo:.2f} to {hi:.2f}: b=0 {h[0]:.3f}, b=1 {h[20]:.3f}, best {h.max():.3f} at b={B[h.argmax()]}")
