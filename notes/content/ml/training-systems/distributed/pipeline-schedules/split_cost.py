"""Cost of splitting one stage's backward into input and weight parts with
torch.distributed.pipelining's own functions, on one CPU thread.

For a stage of 4 pre-LayerNorm MLP blocks (as in pp_bench.py) and widths h in
{256, 512, 1024} with 256 tokens per microbatch, each trial runs a forward and
then either
  full:  stage_backward(output, grad_output, inputs)              (one pass)
  split: stage_backward_input(...) then stage_backward_weight(...)  (I, then W)
and records the wall time of each backward part. It also checks that both
produce the same parameter and input gradients.

  OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 split_cost.py --out raw/split-cost.json
"""

import argparse
import json
import statistics as st
import time

import torch
import torch.nn as nn
from torch.distributed.pipelining._backward import stage_backward, stage_backward_input, stage_backward_weight

from pp_bench import Block


def trial(stage, x, gy, mode):
    xi = x.detach().requires_grad_(True)
    y = stage(xi)
    stage.zero_grad(set_to_none=True)
    if mode == "full":
        t0 = time.perf_counter()
        dx = stage_backward(y, gy, [xi])
        t1 = time.perf_counter()
        return {"B": t1 - t0}, [p.grad.clone() for p in stage.parameters()], dx[0].clone()
    t0 = time.perf_counter()
    dinputs, groups = stage_backward_input((y,), [gy], [xi], stage.parameters())
    t1 = time.perf_counter()
    stage_backward_weight(stage.parameters(), groups)
    t2 = time.perf_counter()
    return {"I": t1 - t0, "W": t2 - t1}, [p.grad.clone() for p in stage.parameters()], dinputs[0].clone()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--reps", type=int, default=15)
    args = ap.parse_args()
    torch.set_num_threads(1)
    out = {}
    for h in (256, 512, 1024):
        torch.manual_seed(0)
        stage = nn.Sequential(*[Block(h) for _ in range(4)])
        x = torch.randn(4, 64, h)
        gy = torch.randn(4, 64, h)
        res = {"B": [], "I": [], "W": [], "F": []}
        for k in range(args.reps + 3):
            for mode in ("full", "split") if k % 2 == 0 else ("split", "full"):
                t0 = time.perf_counter()
                with torch.no_grad():
                    stage(x)
                tf = time.perf_counter() - t0
                times, g, gx = trial(stage, x, gy, mode)
                if k >= 3:
                    for key, val in times.items():
                        res[key].append(val * 1e3)
                    if mode == "full":
                        res["F"].append(tf * 1e3)
                if mode == "full":
                    gref, gxref = g, gx
                else:
                    gsplit, gxsplit = g, gx
        diff = max((a - b).abs().max().item() for a, b in zip(gref, gsplit))
        diffx = (gxref - gxsplit).abs().max().item()
        out[h] = {k: {"median": st.median(v), "min": min(v), "max": max(v)} for k, v in res.items()}
        out[h]["split_over_full"] = st.median(res["I"]) / st.median(res["B"]) + st.median(res["W"]) / st.median(res["B"])
        out[h]["max_abs_grad_diff"] = max(diff, diffx)
        print(h, {k: round(v["median"], 2) for k, v in out[h].items() if isinstance(v, dict)}, round(out[h]["split_over_full"], 3), out[h]["max_abs_grad_diff"])
    with open(args.out, "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()
