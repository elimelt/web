"""Compare routes.seat with DeepSeek's own code. Needs torch and a copy of
https://github.com/deepseek-ai/eplb/blob/main/eplb.py. usage: python check_balancer.py DIR_OF_EPLB"""
import sys
import numpy as np, torch
sys.path.insert(0, sys.argv[1])
import eplb
from routes import *

def theirs(load, gpus, slots):
    names, _, copies = eplb.rebalance_experts(torch.tensor(load[None]), slots, 1, 1, gpus)
    return names[0].reshape(gpus, -1).tolist(), copies[0].numpy()

rng = np.random.default_rng(1)
n = 0
for _ in range(300):
    # Whole numbers, all different, so that the order of equal loads can't matter.
    load = rng.permutation(5000)[:N].astype(np.float32)
    for gpus, slots in ((8, 64), (8, 72), (16, 64), (64, 64), (64, 128), (80, 80), (96, 96)):
        ours, copies = seat(load, gpus, slots)
        t, c = theirs(load, gpus, slots)
        assert (copies == c).all()
        assert np.allclose(np.sort(per_gpu(load, ours, copies)), np.sort(per_gpu(load, t, c)), rtol=1e-5), (gpus, slots)
        n += 1
print(f"{n} layouts give every GPU the same load as DeepSeek's")
