"""The tanh Shakespeare model of rnn_lab.py from a start that keeps the whole
gradient: does training leave the factor there?

  python3 restart.py 1.2 0 input.txt runs/vanilla-x1.2-s0.json   # orthogonal U times 1.2, seed 0

The same data, budget and seeds as rnn_lab.py; only U differs at the start. A
scale of 1.2 brings what is left after 50 letters close to 1 in this network.
"""

import sys
from types import SimpleNamespace

import numpy as np

import rnn_lab

Net = rnn_lab.Net


def start(scale):
    def make(arch, V, H, rng, **kw):
        net = Net(arch, V, H, rng, **kw)
        q, r = np.linalg.qr(rng.normal(size=(H, H)))
        net.p["U"] = (scale * q * np.sign(np.diag(r))).astype(net.p["U"].dtype)
        return net

    return make


if __name__ == "__main__":
    scale, seed, data, out = sys.argv[1:5]
    rnn_lab.Net = start(float(scale))
    rnn_lab.train(SimpleNamespace(
        arch="vanilla", seed=int(seed), hidden=0, data=data, out=out, batch=32, seq=64, lr=2e-3, clip=5.0,
        steps=3000, cosine=1, log_every=100, eval_every=500, save=""))
