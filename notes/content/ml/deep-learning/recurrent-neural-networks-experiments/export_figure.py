"""Exports the seed-0 vanilla RNN and LSTM for the RnnSensitivity figure, and
writes the NumPy reference values its test compares against.

The weights come from rnn_lab.py runs with --save (the same command as
runs/vanilla-s0.json and runs/lstm-s0.json, which these retrains reproduce
exactly):

  for a in vanilla lstm; do
    OPENBLAS_NUM_THREADS=1 python3 rnn_lab.py train --arch $a --seed 0 \
      --steps 3000 --eval_every 500 --data input.txt \
      --out /tmp/$a-s0.json --save /tmp/$a-s0.npz
  done
  python3 export_figure.py /tmp/vanilla-s0.npz /tmp/lstm-s0.npz input.txt \
    ../../../../quartz-site/plugins/mdx/test/rnn-sensitivity.fixture.json

Outputs:
  figure/weights.bin.gz  both models at float16: "RNNS", a uint32 header
                         length, a JSON header, then little-endian float16s
  figure/initial.json    the figure's opening state, computed here in NumPy
  <fixture>              reference sensitivities, logits and reach values

Every reference value is computed in float64 from the float16 weights, with
rnn_lab.py's own forward and BPTT code.
"""
import gzip
import json
import os
import struct
import sys

import numpy as np

import rnn_lab

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_TEXT = "First Citizen: Before we proceed any further, hear me speak."
ORDER = ["Wx", "U", "b", "Wy", "by"]


def load_net(arch, path, V):
    p = np.load(path)
    H = p["U"].shape[0]
    net = rnn_lab.Net(arch, V, H, np.random.default_rng(0), dtype=np.float64)
    for k in ORDER:
        net.p[k] = p[k].astype(np.float16).astype(np.float64)
    return net, {k: p[k].astype(np.float16) for k in ORDER}


def sensitivity(net, ids, end, target=None):
    """||dL/ds_t|| / ||dL/ds_end|| for t = 0..end, L the cross-entropy of the
    character after position end (target, or the model's top choice), from a
    zero state before ids[0]. Also returns the logits after ids[end]."""
    X = np.array([ids[: end + 1]])
    logits, *_ = net.forward(X, net.zero_state(1))
    last = logits[0, -1]
    y = int(np.argmax(last)) if target is None else target
    Y = np.zeros_like(X)
    Y[0, -1] = y
    *_, norms, _ = rnn_lab.loss_and_grad(net, X, Y, net.zero_state(1), record=True, last_only=True)
    return (norms[0] / norms[0, -1]).tolist(), last.tolist(), y


def main():
    vpath, lpath, data, fixture = sys.argv[1:5]
    tr, val, chars = rnn_lab.load(data)
    V = len(chars)
    stoi = {c: i for i, c in enumerate(chars)}
    nets, raw = {}, {}
    for arch, path in [("vanilla", vpath), ("lstm", lpath)]:
        nets[arch], raw[arch] = load_net(arch, path, V)

    # ---- weights file
    header = {"chars": "".join(chars), "models": []}
    blobs, offset = [], 0
    for arch in ["vanilla", "lstm"]:
        m = {"arch": arch, "hidden": nets[arch].H, "tensors": []}
        for k in ORDER:
            a = raw[arch][k]
            m["tensors"].append({"name": k, "shape": list(a.shape), "offset": offset})
            blobs.append(a.astype("<f2").tobytes())
            offset += a.size
        header["models"].append(m)
    hb = json.dumps(header, separators=(",", ":")).encode()
    hb += b" " * ((-len(hb) - 8) % 2)  # keep the float16 data 2-byte aligned
    os.makedirs(os.path.join(HERE, "figure"), exist_ok=True)
    with open(os.path.join(HERE, "figure", "weights.bin.gz"), "wb") as f:
        f.write(gzip.compress(b"RNNS" + struct.pack("<I", len(hb)) + hb + b"".join(blobs), 9, mtime=0))

    # ---- opening state of the figure
    ids = [stoi[c] for c in DEFAULT_TEXT]
    initial = {"text": DEFAULT_TEXT, "end": len(ids) - 1, "models": {}}
    for arch, net in nets.items():
        sens, logits, y = sensitivity(net, ids, len(ids) - 1)
        lg = np.array(logits)
        pr = np.exp(lg - lg.max()); pr /= pr.sum()
        top = np.argsort(-pr)[:3]
        initial["models"][arch] = {"sens": sens, "target": y, "top": [[chars[i], float(pr[i])] for i in top]}
    json.dump(initial, open(os.path.join(HERE, "figure", "initial.json"), "w"), separators=(",", ":"))

    # ---- test fixture
    cases = []
    texts = [DEFAULT_TEXT, "KING RICHARD III: Now is the winter of our discontent", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]
    for text in texts:
        tid = [stoi[c] for c in text]
        for end, target in [(len(tid) - 1, None), (len(tid) // 2, tid[len(tid) // 2 + 1])]:
            case = {"text": text, "end": end, "models": {}}
            for arch, net in nets.items():
                sens, logits, y = sensitivity(net, tid, end, target)
                case["models"][arch] = {"sens": sens, "logits": logits, "target": y}
            cases.append(case)

    # The 64 validation windows rnn_lab.reach() uses (seed 123, 100 characters
    # of warm-up, 100 in the window, then the target), with the median ratio
    # recomputed from the float16 weights.
    K, warm, T = 64, 100, 100
    starts = np.random.default_rng(123).integers(0, len(val) - warm - T - 1, K)
    windows = ["".join(chars[i] for i in val[s : s + warm + T + 1]) for s in starts]
    reach16 = {}
    for arch, net in nets.items():
        reach16[arch] = [float(v) for v in rnn_lab.reach(net, val)]
    recorded = {}
    for arch in nets:
        run = json.load(open(os.path.join(HERE, "runs", f"{arch}-s0.json")))
        recorded[arch] = run["reach_final"]
    json.dump({"cases": cases, "windows": windows, "reach16": reach16, "reach_recorded": recorded}, open(fixture, "w"))


if __name__ == "__main__":
    main()
