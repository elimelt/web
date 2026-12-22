"""Which dropout regions need identical and which need distinct RNG streams.

  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 rng_check.py --out rng-t4.json

Megatron-LM keeps two CUDA RNG states (tensor_parallel/random.py,
model_parallel_cuda_manual_seed): the default state, seeded with `seed` on
every rank of a TP group, and the 'model-parallel-rng' state, seeded with
seed + 2718 + tp_rank. Dropout on replicated activations uses the default
state; dropout inside the TP region (attention probabilities of this rank's
heads) and, under sequence parallelism, all dropout on sequence shards runs
inside get_cuda_rng_tracker().fork(). This script uses torch.Generator
objects for the two states and measures what happens under other choices.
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
ap.add_argument("--out", required=True)
ap.add_argument("--p", type=float, default=0.1)
args = ap.parse_args()

dist.init_process_group("gloo")
rank, t = dist.get_rank(), dist.get_world_size()
cfg = dict(V=512, h=64, H=8, KV=4, hd=8, ffn=256, s=32, b=2)
full = L.init_full(cfg, seed=0)
g = torch.Generator().manual_seed(1000)
ids = torch.randint(0, cfg["V"], (cfg["s"], cfg["b"]), generator=g)
target = torch.randint(0, cfg["V"], (cfg["s"], cfg["b"]), generator=g)
SEED = 1234


def gather(x):
    out = [torch.empty_like(x) for _ in range(t)]
    dist.all_gather(out, x.contiguous())
    return out


def make_drop(gen, store):
    def drop(x):
        keep = torch.rand(x.shape, generator=gen, dtype=torch.float64) >= args.p
        store.append(keep)
        return x * keep / (1 - args.p)

    return drop


# (sp, generator for hidden dropout, generator for attention dropout)
SCENARIOS = {
    "tp_megatron": (False, "default", "tp"),
    "tp_same_seed_everywhere": (False, "default", "default"),
    "tp_rank_seed_everywhere": (False, "tp", "tp"),
    "sp_megatron": (True, "tp", "tp"),
    "sp_same_seed_everywhere": (True, "default", "default"),
}

res = {"t": t, "p": args.p, "independent_agreement": (1 - args.p) ** 2 + args.p**2, "scenarios": {}}
for name, (sp, hid_kind, attn_kind) in SCENARIOS.items():
    gens = {
        "default": torch.Generator().manual_seed(SEED),  # same on every TP rank
        "tp": torch.Generator().manual_seed(SEED + 2718 + rank),  # distinct per TP rank
    }
    hid_masks, attn_masks, hid_out = [], [], []
    hid_drop = make_drop(gens[hid_kind], hid_masks)

    def hidden(x):
        y = hid_drop(x)
        hid_out.append(y.detach())
        return y

    S = L.Shards(full, cfg, rank, t)
    loss = L.tp_forward(S, ids, target, cfg, sp=sp, drops={"hidden": hidden, "attn": make_drop(gens[attn_kind], attn_masks)})
    loss.backward()
    L.finalize_grads(S, sp)

    def agreement(masks):
        a = torch.cat([m.reshape(-1) for m in masks]).double()
        allm = gather(a)
        return float(sum((allm[0] == allm[r]).double().mean() for r in range(1, t)) / (t - 1))

    losses = gather(loss.detach().reshape(1))
    ln_grads = gather(S.p["ln1_w"].grad)
    hid_diff = max((o - x).abs().max().item() for o, x in zip(gather(hid_out[-1]), [hid_out[-1]] * t)) if not sp else None
    hd = torch.tensor([hid_diff if hid_diff is not None else -1.0], dtype=torch.float64)
    dist.all_reduce(hd, op=dist.ReduceOp.MAX)
    res["scenarios"][name] = {
        "sp": sp,
        "hidden_rng": hid_kind,
        "attention_rng": attn_kind,
        "attention_mask_agreement_across_ranks": agreement(attn_masks),
        "hidden_mask_agreement_across_ranks": agreement(hid_masks),
        "hidden_activation_max_diff_across_ranks": hd.item() if not sp else None,
        "loss_spread_across_ranks": max(x.item() for x in losses) - min(x.item() for x in losses),
        "ln1_weight_grad_max_diff_across_ranks": max((x - ln_grads[0]).abs().max().item() for x in ln_grads),
    }

if rank == 0:
    with open(args.out, "w") as fh:
        json.dump(res, fh, indent=1)
    print(f"independent masks agree on {res['independent_agreement']:.2f} of elements")
    for n, r in res["scenarios"].items():
        print(n, {k: (round(v, 4) if isinstance(v, float) else v) for k, v in r.items()})
dist.destroy_process_group()
