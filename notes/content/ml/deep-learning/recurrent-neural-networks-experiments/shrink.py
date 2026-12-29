"""Rounds the two trained models of the page's tape to 8 bits.

  python3 shrink.py     # figure/weights.bin.gz (float16) -> figure/weights8.bin

Every tensor gets one scale, its largest entry over 127. The file is "RNN8", a
uint32 header length, a JSON header, then one signed byte per weight.

Also writes what the figure's test compares against, both from rnn_lab.py's
backward pass on the 8-bit weights: the opening state and a few other texts. With
input.txt as an argument it prints how far 8 bits move the median reach over
the 64 validation windows of the note's table.
"""

import gzip
import json
import os
import struct
import sys

import numpy as np

import rnn_lab

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "figure")


TEXTS = ["First Citizen: Before we proceed any further, hear me speak.", "a" * 51, " " * 51, "ROMEO: But soft, what light", "O"]


def reaches(net, chars, text):
    """The norm of dL/dh at each letter over its norm at the last; L is the loss on the likeliest next letter."""
    ids = np.array([[chars.index(c) for c in text]])
    logits, *_ = net.forward(ids, net.zero_state(1))
    best = np.zeros_like(ids)
    best[0, -1] = logits[0, -1].argmax()
    *_, norms, _ = rnn_lab.loss_and_grad(net, ids, best, net.zero_state(1), record=True, last_only=True)
    return (norms[0] / norms[0, -1]).tolist()


def main():
    raw = gzip.open(os.path.join(HERE, "weights.bin.gz")).read()
    size = struct.unpack("<I", raw[4:8])[0]
    header = json.loads(raw[8 : 8 + size])
    half = np.frombuffer(raw[8 + size :], "<f2").astype(np.float64)
    data, nets, exact = [], {}, {}
    for model in header["models"]:
        arch = model["arch"]
        nets[arch] = rnn_lab.Net(arch, len(header["chars"]), model["hidden"], np.random.default_rng(0), dtype=np.float64)
        exact[arch] = rnn_lab.Net(arch, len(header["chars"]), model["hidden"], np.random.default_rng(0), dtype=np.float64)
        for t in model["tensors"]:
            a = half[t["offset"] : t["offset"] + int(np.prod(t["shape"]))]
            t["scale"] = float(np.abs(a).max() / 127)
            data.append(np.round(a / t["scale"]).astype(np.int8))
            nets[arch].p[t["name"]] = (data[-1] * t["scale"]).reshape(t["shape"])
            exact[arch].p[t["name"]] = a.reshape(t["shape"])
    text = json.dumps(header, separators=(",", ":")).encode()
    with open(os.path.join(HERE, "weights8.bin"), "wb") as f:
        f.write(b"RNN8" + struct.pack("<I", len(text)) + text + b"".join(d.tobytes() for d in data))
    cases = [{"text": x, **{k: reaches(net, header["chars"], x) for k, net in nets.items()}} for x in TEXTS]
    with open(os.path.join(HERE, "reference8.json"), "w") as f:
        json.dump(cases, f, separators=(",", ":"))
    if len(sys.argv) > 1:
        val = rnn_lab.load(sys.argv[1])[1]
        for arch in nets:
            a, b = rnn_lab.reach(exact[arch], val), rnn_lab.reach(nets[arch], val)
            print(arch, *(f"{k} back: {a[k]:.1e} at 16 bits, {b[k]:.1e} at 8;" for k in (10, 25, 50)))


if __name__ == "__main__":
    main()
