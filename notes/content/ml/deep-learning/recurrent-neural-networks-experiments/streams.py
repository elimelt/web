"""Where the LSTMs of the Shakespeare table lose on held-out text, stream by stream.

  python3 streams.py input.txt lstm-s0.npz lstm-s1.npz lstm-s2.npz > results/streams.json

rnn_lab.evaluate() cuts the held-out split into 32 streams and reads each from
an empty state, about 3,485 letters long. This gives the loss of each stream.
The .npz files are what rnn_lab.py train --save writes.
"""

import json
import sys

import numpy as np

import rnn_lab

STUCK = 3.0  # nats per letter; the other streams all stay near 2


def per_stream(net, val, B=32, T=128):
    L = (len(val) - 1) // B
    xs, ys = val[: B * L].reshape(B, L), val[1 : B * L + 1].reshape(B, L)
    state, loss, cell, keep = net.zero_state(B), [], [], []
    for s in range(0, L, T):
        logits, _, cache, state = net.forward(xs[:, s : s + T], state)
        logp = rnn_lab.xent(logits.astype(np.float64), ys[:, s : s + T])[2]
        loss.append(-np.take_along_axis(logp, ys[:, s : s + T][..., None], -1)[..., 0])
        cell.append(np.abs(state[1]).max(1))
        keep.append(np.mean([(c[3] > 0.95).mean(1) for c in cache], 0))
    return np.concatenate(loss, 1), np.array(cell), np.array(keep)


if __name__ == "__main__":
    val = rnn_lab.load(sys.argv[1])[1]
    out = []
    for path in sys.argv[2:]:
        net = rnn_lab.Net("lstm", 65, 128, np.random.default_rng(0))
        saved = np.load(path)
        net.p = {k: saved[k] for k in net.p}
        loss, cell, keep = per_stream(net, val)
        each = loss.mean(1)
        stuck = each > STUCK
        out.append({
            "all": round(float(loss.mean()), 3),
            "stuck": [{"stream": int(i), "loss": round(float(each[i]), 2), "from letter": int(np.argmax(np.convolve(loss[i], np.ones(50) / 50, "valid") > 4)),
                       "largest cell value at the end": round(float(cell[-1, i]), 1)} for i in np.flatnonzero(stuck)],
            "others": round(float(loss[~stuck].mean()), 3),
            "their worst stream": round(float(each[~stuck].max()), 2),
            "their largest cell value at the end": round(float(np.median(cell[-1, ~stuck])), 1),
        })
    print(json.dumps(out, indent=1))
