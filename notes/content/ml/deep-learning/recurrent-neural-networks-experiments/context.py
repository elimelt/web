"""How much of the text do the two seed-0 Shakespeare models use? Their loss on
held-out letters when they start from an empty state k letters earlier.

  python3 context.py input.txt > results/context.json

8-bit weights (shrink.py), 20,000 letters drawn from the validation split, in nats per letter.
"""

import json
import os
import struct
import sys

import numpy as np

import rnn_lab

HERE = os.path.dirname(os.path.abspath(__file__))


def nets():
    raw = open(os.path.join(HERE, "figure", "weights8.bin"), "rb").read()
    size = struct.unpack("<I", raw[4:8])[0]
    header, data = json.loads(raw[8 : 8 + size]), np.frombuffer(raw[8 + size :], np.int8)
    for m in header["models"]:
        net = rnn_lab.Net(m["arch"], len(header["chars"]), m["hidden"], np.random.default_rng(0))
        for t in m["tensors"]:
            part = data[t["offset"] : t["offset"] + int(np.prod(t["shape"]))]
            net.p[t["name"]] = (part * t["scale"]).reshape(t["shape"]).astype(np.float32)
        yield m["arch"], net


if __name__ == "__main__":
    val = rnn_lab.load(sys.argv[1])[1]
    at = np.random.default_rng(0).integers(200, len(val) - 1, 20000)
    out = {}
    for arch, net in nets():
        out[arch] = {}
        for k in (2, 5, 10, 20, 50, 100):
            loss = []
            for some in np.split(at, 20):
                x = val[some[:, None] + np.arange(-k + 1, 1)]
                logits = net.forward(x, net.zero_state(len(some)))[0][:, -1]
                loss.append(rnn_lab.xent(logits.astype(np.float64), val[some + 1])[0])
            out[arch][k] = round(float(np.mean(loss)), 3)
    print(json.dumps(out, indent=1))
