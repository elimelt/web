"""The trained networks with only the last ten books open, against the last 50.

    python3 cover_nets.py     after attention.py has run for seeds 0 and 1
"""
import json
from pathlib import Path

import numpy as np
import torch

from attention import Net, evaluate
from data import Data

d = Data()
test, _ = d.split()
out = {}
for kind in ("attention", "age"):
    for seed in (0, 1):
        net = Net(kind)
        net.load_state_dict(torch.load(f"/tmp/seqrec-{kind}-{seed}.pt", weights_only=False)["best"][1])
        a, b = evaluate(net, d, test), evaluate(net, d, test, keep=10)
        out[f"{kind}-{seed}"] = {str(k): [round(float((r <= k).mean()), 4) for r in (a, b)] for k in (10, 50)}
        print(kind, seed, out[f"{kind}-{seed}"], flush=True)
Path(__file__).with_name("results-nets-last-ten.json").write_text(json.dumps(out, indent=1) + "\n")
