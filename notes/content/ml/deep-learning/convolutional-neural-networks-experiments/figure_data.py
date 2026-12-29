"""Data for the note's figures.

weights.json   the network of ../cnn-mnist/cnn_mnist_model.json, 16 bits a
               weight, with its ten test digits and the scores NumPy recorded
answers.json   what the three networks below answer for each of those digits wherever it
               fits into the frame; room is how far it can go up, down, left
               and right

Run after last_layer.py --seed 0 --save NETS:
    python figure_data.py --data mnist.npz --nets NETS

The networks: the page's own; the page's own with only its last layer trained
again, on digits moved by up to 4 pixels; and conv3+mean, trained on digits in
the middle.
"""

import argparse
import base64
import copy
import json
from pathlib import Path

import numpy as np
import torch

from last_layer import Net, init, move, predict, score, train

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
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--nets", type=Path, required=True)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()
    model = json.loads((HERE.parent / "cnn-mnist/cnn_mnist_model.json").read_text())
    x = torch.tensor([d["pixels"] for d in model["digits"]], dtype=torch.float32).reshape(-1, 1, 28, 28) / 255

    (FIGURES / "slide/weights.json").write_text(json.dumps({
        "from": "cnn-mnist/cnn_mnist_model.json by figure_data.py",
        "weights": {k: pack(v) for k, v in model["weights"].items()},
        "digits": [{"label": d["label"], "logits": d["logits"], "pixels": base64.b64encode(bytes(d["pixels"])).decode()} for d in model["digits"]],
    }, separators=(",", ":")) + "\n")

    d = np.load(args.data)
    images = lambda k: torch.tensor(d[k], dtype=torch.float32)[:, None] / 255
    labels = lambda k: torch.tensor(d[k], dtype=torch.long)
    nets = {"flat": stored(model)}
    torch.manual_seed(args.seed)
    nets["refit"] = copy.deepcopy(nets["flat"])
    init(nets["refit"].out)
    train(nets["refit"], images("x_train"), labels("y_train"), args.seed, reach=4, only=nets["refit"].out)
    nets["average"] = Net("conv3")
    nets["average"].load_state_dict(torch.load(args.nets / f"conv3+mean-{args.seed}.pt"))
    for name, net in nets.items():
        print(name, json.dumps(score(net, images("x_test"), labels("y_test"))))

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
