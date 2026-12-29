"""Data for the note's figures.

weights.json   the network of ../cnn-mnist/cnn_mnist_model.json, 16 bits a
               weight, with its ten test digits and the scores NumPy recorded
answers.json   what three networks answer for each of those digits wherever it
               fits into the frame; room is how far it can go up, down, left
               and right

Run after last_layer.py --seed 0 --save NETS:
    python figure_data.py --nets NETS
"""

import argparse
import base64
import json
from pathlib import Path

import numpy as np
import torch

from last_layer import Net, move, predict

HERE = Path(__file__).resolve().parent
FIGURES = HERE.parents[3] / "src/figures/ml/deep-learning/convolutional-neural-networks"


def pack(values):
    v = np.asarray(values, np.float64)
    scale = np.abs(v).max() / 32767
    return {"scale": float(f"{scale:.8g}"), "data": base64.b64encode(np.round(v / scale).astype("<i2").tobytes()).decode()}


def stored(model):
    """The NumPy network, as the page runs it, in the shape torch wants."""
    w = {k: np.array(v, np.float32).reshape(model["shapes"][k]) for k, v in model["weights"].items()}
    net = Net("flat")
    net.load_state_dict({k: torch.tensor(v) for k, v in {
        "conv1.weight": w["w1"], "conv1.bias": w["b1"], "conv2.weight": w["w2"], "conv2.bias": w["b2"],
        "out.weight": w["w3"].T, "out.bias": w["b3"]}.items()})
    return net


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--nets", type=Path, required=True)
    args = ap.parse_args()
    model = json.loads((HERE.parent / "cnn-mnist/cnn_mnist_model.json").read_text())
    x = torch.tensor([d["pixels"] for d in model["digits"]], dtype=torch.float32).reshape(-1, 1, 28, 28) / 255

    (FIGURES / "slide/weights.json").write_text(json.dumps({
        "from": "cnn-mnist/cnn_mnist_model.json by figure_data.py",
        "weights": {k: pack(v) for k, v in model["weights"].items()},
        "digits": [{"label": d["label"], "logits": d["logits"], "pixels": base64.b64encode(bytes(d["pixels"])).decode()} for d in model["digits"]],
    }, separators=(",", ":")) + "\n")

    nets = {"flat": stored(model)}
    for name, head in (("conv3+mean", "conv3"), ("flat+moved", "flat")):
        nets[name] = Net(head)
        nets[name].load_state_dict(torch.load(args.nets / f"{name}-0.pt"))
    answers = []
    for i, image in enumerate(x):
        ink = image[0].nonzero()
        (up, left), (low, far) = ink.min(0).values.tolist(), ink.max(0).values.tolist()
        room = [up, 27 - low, left, 27 - far]
        rows = {}
        for name, net in nets.items():
            moved = [move(image[None], dy, dx) for dy in range(-room[0], room[1] + 1) for dx in range(-room[2], room[3] + 1)]
            rows[name] = "".join(map(str, predict(net, torch.cat(moved)).tolist()))
        answers.append({"room": room, "answers": rows})
        print(i, {name: f"{r.count(str(i))} of {len(r)}" for name, r in rows.items()})
    (FIGURES / "answers/answers.json").write_text(json.dumps(answers, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
