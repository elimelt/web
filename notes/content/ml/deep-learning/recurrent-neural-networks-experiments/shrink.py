"""Rounds a trained tanh network and LSTM to 8 bits for the page's chart.

  python3 shrink.py tanh_0.005_0.npz lstm_0.04_0.npz input.txt     # -> figure/weights8.bin

The .npz files are what shakespeare.py train writes. Every tensor gets one scale, its largest entry over
127. The file is "RNN8", a uint32 header length, a JSON header, then one signed byte per weight.

Also writes what the figure's test compares against, from rnn_lab.py's backward pass on the 8-bit weights:
the opening state and a few other texts. Prints how far 8 bits move the held-out loss.
"""

import json
import os
import struct
import sys

import numpy as np

import rnn_lab

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "figure")


TEXTS = ["First Citizen:\nBefore we proceed any further, hear me speak.", "First Citizen: Before we proceed any further, hear me speak.",
         "a" * 51, " " * 51, "ROMEO: But soft, what light", "O"]


def reaches(net, chars, text):
    """The norm of dL/dh at each letter over its norm at the last; L is the loss on the likeliest next letter."""
    ids = np.array([[chars.index(c) for c in text]])
    logits, *_ = net.forward(ids, net.zero_state(1))
    best = np.zeros_like(ids)
    best[0, -1] = logits[0, -1].argmax()
    *_, norms, _ = rnn_lab.loss_and_grad(net, ids, best, net.zero_state(1), record=True, last_only=True)
    return (norms[0] / norms[0, -1]).tolist()


def main():
    _, val, chars = rnn_lab.load(sys.argv[3])
    data, nets, header, offset = [], {}, {"chars": "".join(chars), "models": []}, 0
    for arch, path in zip(("vanilla", "lstm"), sys.argv[1:3]):
        saved = np.load(path)
        H = saved["U"].shape[0]
        nets[arch] = rnn_lab.Net(arch, len(chars), H, np.random.default_rng(0), dtype=np.float64)
        model = {"arch": arch, "hidden": H, "tensors": []}
        for name in ("Wx", "U", "b", "Wy", "by"):
            a = saved[name].astype(np.float64)
            scale = float(np.abs(a).max() / 127)
            model["tensors"].append({"name": name, "shape": list(a.shape), "offset": offset, "scale": scale})
            data.append(np.round(a / scale).astype(np.int8))
            offset += a.size
            nets[arch].p[name] = data[-1] * scale
        header["models"].append(model)
        whole = rnn_lab.Net(arch, len(chars), H, np.random.default_rng(0))
        whole.p = {k: saved[k] for k in whole.p}
        print(arch, "held-out loss", round(rnn_lab.evaluate(whole, val), 3), "at 8 bits", round(rnn_lab.evaluate(nets[arch], val), 3))
    text = json.dumps(header, separators=(",", ":")).encode()
    with open(os.path.join(HERE, "weights8.bin"), "wb") as f:
        f.write(b"RNN8" + struct.pack("<I", len(text)) + text + b"".join(d.tobytes() for d in data))
    cases = [{"text": x, **{k: reaches(net, header["chars"], x) for k, net in nets.items()}} for x in TEXTS]
    with open(os.path.join(HERE, "reference8.json"), "w") as f:
        json.dump(cases, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
