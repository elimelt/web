"""Checks TP and TP+SP against a single-process reference and counts every collective.

Run with t processes:
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 tp_check.py --kv 4 --out tp-t4.json

For each mode (tp, sp, sp_save_gathered) it runs one forward and backward on
the sharded model, compares the loss and every parameter gradient with the
reference, and records each collective's phase, kind, shape, the bytes a ring
implementation sends per rank, and the bytes gloo actually wrote (wchar).
"""

import argparse
import json
import os
import sys

import torch
import torch.distributed as dist

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tp_lib as L  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--kv", type=int, default=4)
ap.add_argument("--dtype", default="float64")
ap.add_argument("--seed", type=int, default=0)
ap.add_argument("--out", required=True)
args = ap.parse_args()

dist.init_process_group("gloo")
rank, t = dist.get_rank(), dist.get_world_size()
dtype = getattr(torch, args.dtype)
cfg = dict(V=512, h=64, H=8, KV=args.kv, hd=8, ffn=256, s=32, b=2)

kv_groups = None
if cfg["KV"] < t:
    rep = t // cfg["KV"]
    kv_groups = [dist.new_group(list(range(g * rep, (g + 1) * rep))) for g in range(cfg["KV"])]

full = L.init_full(cfg, seed=args.seed, dtype=dtype)
gen = torch.Generator().manual_seed(1000 + args.seed)
ids = torch.randint(0, cfg["V"], (cfg["s"], cfg["b"]), generator=gen)
target = torch.randint(0, cfg["V"], (cfg["s"], cfg["b"]), generator=gen)

# Reference: full matrices, one process, plain autograd.
ref = {k: v.clone().requires_grad_(True) for k, v in full.items()}
ref_saved = L.SavedBytes(ref.values())
with ref_saved.ctx():
    ref_loss = L.reference_forward(ref, ids, target, cfg)
ref_loss.backward()

results = {"t": t, "cfg": cfg, "dtype": args.dtype, "seed": args.seed, "ref_loss": ref_loss.item(), "ref_saved_bytes": ref_saved.total(), "ref_saved_by_region": ref_saved.region, "modes": {}}

for mode in ("tp", "sp", "sp_save_gathered"):
    sp = mode != "tp"
    S = L.Shards(full, cfg, rank, t, kv_groups)
    L.LOG.clear()
    saved = L.SavedBytes(S.p.values())
    dist.barrier()
    L.PHASE["name"] = "fwd"
    with saved.ctx():
        loss = L.tp_forward(S, ids, target, cfg, sp=sp, save_gathered=(mode == "sp_save_gathered"))
    L.PHASE["name"] = "bwd"
    loss.backward()
    L.PHASE["name"] = "step"
    L.finalize_grads(S, sp)

    err = abs(loss.item() - ref_loss.item())
    per_param = {}
    for n, v in S.p.items():
        rg = (ref["wq"].grad, ref["wk"].grad, ref["wv"].grad) if n == "wqkv" else ref[n].grad
        e = (v.grad - S.reference_slice(n, rg, cfg)).abs().max().item()
        scale = max(x.abs().max().item() for x in rg) if n == "wqkv" else rg.abs().max().item()
        per_param[n] = (e, scale)
    worst = torch.tensor([err] + [e for e, _ in per_param.values()], dtype=torch.float64)
    dist.all_reduce(worst, op=dist.ReduceOp.MAX)  # not logged: bookkeeping only
    sb = torch.tensor([float(saved.total())], dtype=torch.float64)
    sb_all = [torch.zeros(1, dtype=torch.float64) for _ in range(t)]
    dist.all_gather(sb_all, sb)
    results["modes"][mode] = {
        "loss": loss.item(),
        "max_abs_err_loss": worst[0].item(),
        "max_abs_err_grad": worst[1:].max().item(),
        "max_abs_err_by_param": {n: worst[1 + i].item() for i, n in enumerate(per_param)},
        "grad_scale_by_param": {n: s for n, (_, s) in per_param.items()},
        "saved_bytes_per_rank": [x.item() for x in sb_all],
        "saved_by_region_rank0": saved.region,
        "collectives": list(L.LOG),
    }

if rank == 0:
    with open(args.out, "w") as fh:
        json.dump(results, fh, indent=1)
    for mode, r in results["modes"].items():
        tot = sum(c["ring"] for c in r["collectives"])
        wc = sum(c["wchar"] for c in r["collectives"])
        print(f"t={t} kv={cfg['KV']} {mode:17s} loss err {r['max_abs_err_loss']:.2e} grad err {r['max_abs_err_grad']:.2e} "
              f"collectives {len(r['collectives'])} ring bytes {tot:.0f} gloo bytes {wc} saved/rank {r['saved_bytes_per_rank'][0]:.0f}")
dist.destroy_process_group()
