"""Is the frame's edge what still hurts the network that averages its maps?

Runs conv3+mean from last_layer.py on 2,000 test digits in a 68 x 68 frame,
blank around, so that nothing near the digit is cut off. The average is taken
over 49 cells as before, counting only what differs from a blank image: the
sum of the differences over all 17 x 17 cells, divided by 49.

`right_in_middle_cells` counts only the 7 x 7 cells of the wide maps that lie
over the frame of the training images; `right_in_moved_cells` moves those cells
along with the digit, which works for whole cells of 4 pixels.

Run: python wider_frame.py --data mnist.npz --nets NETS --seed 0
"""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

from last_layer import Net, move

HERE = Path(__file__).resolve().parent


@torch.no_grad()
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--nets", type=Path, required=True)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()
    d = np.load(args.data)
    x = torch.tensor(d["x_test"], dtype=torch.float32)[:, None] / 255
    y = torch.tensor(d["y_test"], dtype=torch.long)
    x, y = x[:2000], y[:2000]
    net = Net("conv3")
    net.load_state_dict(torch.load(args.nets / f"conv3+mean-{args.seed}.pt"))

    big = F.pad(x, (20,) * 4)
    blank = net.features(torch.zeros(1, 1, 68, 68))
    rest = net.features(torch.zeros(1, 1, 28, 28)).mean((2, 3))
    home, rows = None, []
    for s in (0, 1, 2, 3, 4, 5, 6, 8):
        frame = torch.cat([net(b).argmax(1) for b in move(x, 0, s).split(1000)])
        extra = torch.cat([net.features(b) - blank for b in move(big, 0, s).split(500)])
        read = lambda part: net.out(part.sum((2, 3)) / 49 + rest)
        share = lambda part: (read(part).argmax(1) == y).float().mean().item()
        out = read(extra)
        home = out if home is None else home
        rows.append({
            "px_right": s,
            "right_in_frame": (frame == y).float().mean().item(),
            "right_in_wide_frame": (out.argmax(1) == y).float().mean().item(),
            "right_in_middle_cells": share(extra[:, :, 5:12, 5:12]),
            "right_in_moved_cells": None if s % 4 else share(extra[:, :, 5:12, 5 + s // 4 : 12 + s // 4]),
            "answers_changed": int((out.argmax(1) != home.argmax(1)).sum()),
            "largest_change_of_a_score": round((out - home).abs().max().item(), 4),
        })
        print(rows[-1], flush=True)
    (HERE / f"wider_frame_seed{args.seed}.json").write_text(json.dumps({"digits": len(x), "moves": rows}, indent=1) + "\n")


if __name__ == "__main__":
    main()
