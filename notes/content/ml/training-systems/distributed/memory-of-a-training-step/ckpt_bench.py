"""Step time and retained activation bytes for no, selective and full
activation checkpointing on an 8-layer Llama-style model (autocast BF16, FP32
parameters, Adam). Timing runs one thread and must run under the shared lock:

    OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 ckpt_bench.py

Modes are interleaved within each repeat so that drift in the shared VM's
speed affects all of them alike. Writes ckpt-bench.json.
"""
import json
import statistics
import time

import torch

import ckpt
import memtrack
import model as M

CFG = dict(V=8192, h=512, a=8, g=2, f=1792, L=8)
B, S = 2, 1024
MODES = ["none", "selective-alt", "selective", "full"]
REPEATS, WARMUP, MEASURED = 5, 1, 3


def build(mode, seed=0):
    torch.manual_seed(seed)
    m = M.LlamaModel(norm="fused", gqa="sdpa", **CFG)
    m.block_fn = ckpt.block_fn(mode)
    opt = torch.optim.Adam(m.parameters(), lr=1e-4, foreach=False)
    gen = torch.Generator().manual_seed(seed)
    x = torch.randint(0, CFG["V"], (B, S + 1), generator=gen)
    return m, opt, x[:, :-1].clone(), x[:, 1:].clone()


def step(m, opt, ids, tgt):
    opt.zero_grad(set_to_none=True)
    with torch.autocast("cpu", torch.bfloat16):
        loss = m(ids, tgt, torch.bfloat16)
    loss.backward()
    opt.step()
    return loss


def retained_bytes(mode):
    """Bytes of forward-created tensors alive at the end of the forward pass,
    and the step's peak live bytes, from the memtrack timeline."""
    m, opt, ids, tgt = build(mode)
    step(m, opt, ids, tgt)
    tl = memtrack.Timeline(m, opt)
    with tl:
        opt.zero_grad(set_to_none=True)
        tl.phase = "forward"
        with torch.autocast("cpu", torch.bfloat16):
            loss = m(ids, tgt, torch.bfloat16)
        end = len(tl.samples) - 1
        tl.phase = "backward"
        loss.backward()
        tl.phase = "optimizer"
        opt.step()
    tot = [x[6] for x in tl.samples]
    return dict(act_end_forward=tl.samples[end][5]["act"], wcopy_end_forward=tl.samples[end][5]["wcopy"], peak=max(tot))


def main():
    torch.set_num_threads(1)
    out = {"config": dict(CFG, b=B, s=S, threads=1, repeats=REPEATS, measured_steps=MEASURED), "modes": {}}
    for mode in MODES:
        out["modes"][mode] = dict(retained_bytes(mode), times=[])
    # Losses must agree: checkpointing changes memory and time, not the math.
    losses = {}
    for mode in MODES:
        m, opt, ids, tgt = build(mode, seed=1)
        losses[mode] = [step(m, opt, ids, tgt).item() for _ in range(3)]
    out["losses"] = losses
    models = {mode: build(mode) for mode in MODES}
    for r in range(REPEATS):
        for mode in MODES:
            m, opt, ids, tgt = models[mode]
            for _ in range(WARMUP):
                step(m, opt, ids, tgt)
            t0 = time.perf_counter()
            for _ in range(MEASURED):
                step(m, opt, ids, tgt)
            dt = (time.perf_counter() - t0) / MEASURED
            out["modes"][mode]["times"].append(dt)
            print(f"repeat {r} {mode:14s} {dt:.3f} s/step", flush=True)
    base = statistics.median(out["modes"]["none"]["times"])
    for mode in MODES:
        t = out["modes"][mode]["times"]
        ratios = [x / y for x, y in zip(t, out["modes"]["none"]["times"])]
        out["modes"][mode].update(median_s=statistics.median(t), min_s=min(t), max_s=max(t),
                                  ratio_median=statistics.median(ratios), ratio_min=min(ratios), ratio_max=max(ratios))
        print(f"{mode:14s} median {statistics.median(t):.3f} s [{min(t):.3f}, {max(t):.3f}]  "
              f"vs none x{statistics.median(ratios):.3f} [{min(ratios):.3f}, {max(ratios):.3f}]  "
              f"retained {out['modes'][mode]['act_end_forward']/2**20:.1f} MiB  peak {out['modes'][mode]['peak']/2**20:.1f} MiB")
    print("losses", losses)
    json.dump(out, open("ckpt-bench.json", "w"), indent=1)


if __name__ == "__main__":
    main()
