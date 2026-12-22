"""The same model through PyTorch's parallelize_module, with and without SP.

  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 dtensor_check.py --out dtensor-t4.json

Logs every functional collective DTensor issues (op and input shape) during
forward and backward with a TorchDispatchMode, compares loss and gradients
with the reference in tp_lib.reference_forward, and measures gloo's bytes.
"""

import argparse
import json
import os
import sys

import torch
import torch.distributed as dist
import torch.nn as nn
import torch.nn.functional as F
from torch.distributed.device_mesh import init_device_mesh
from torch.distributed.tensor import Replicate, Shard
from torch.distributed.tensor.debug import CommDebugMode
from torch.distributed.tensor.parallel import (
    ColwiseParallel,
    PrepareModuleInput,
    RowwiseParallel,
    SequenceParallel,
    loss_parallel,
    parallelize_module,
)
from torch.utils._python_dispatch import TorchDispatchMode

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tp_lib as L  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
args = ap.parse_args()

dist.init_process_group("gloo")
rank, t = dist.get_rank(), dist.get_world_size()
mesh = init_device_mesh("cpu", (t,))
torch.set_default_dtype(torch.float64)
cfg = dict(V=512, h=64, H=8, KV=4, hd=8, ffn=256, s=32, b=2)
full = L.init_full(cfg, seed=0)
gen = torch.Generator().manual_seed(1000)
ids = torch.randint(0, cfg["V"], (cfg["s"], cfg["b"]), generator=gen)
target = torch.randint(0, cfg["V"], (cfg["s"], cfg["b"]), generator=gen)


class Attention(nn.Module):
    def __init__(self):
        super().__init__()
        h, H, KV, d = cfg["h"], cfg["H"], cfg["KV"], cfg["hd"]
        self.wq, self.wk, self.wv = nn.Linear(h, H * d, bias=False), nn.Linear(h, KV * d, bias=False), nn.Linear(h, KV * d, bias=False)
        self.wo = nn.Linear(H * d, h, bias=False)

    def forward(self, x):
        q, k, v = self.wq(x), self.wk(x), self.wv(x)  # local tensors holding this rank's heads
        d = cfg["hd"]
        return self.wo(L.attention_core(q, k, v, q.shape[-1] // d, k.shape[-1] // d, d))


class MLP(nn.Module):
    def __init__(self):
        super().__init__()
        self.w1 = nn.Linear(cfg["h"], cfg["ffn"], bias=False)
        self.w2 = nn.Linear(cfg["ffn"], cfg["h"], bias=False)

    def forward(self, x):
        return self.w2(F.gelu(self.w1(x)))


class Model(nn.Module):
    def __init__(self):
        super().__init__()
        self.tok_embeddings = nn.Embedding(cfg["V"], cfg["h"])
        self.attention_norm, self.attention = nn.LayerNorm(cfg["h"]), Attention()
        self.ffn_norm, self.feed_forward = nn.LayerNorm(cfg["h"]), MLP()
        self.norm, self.output = nn.LayerNorm(cfg["h"]), nn.Linear(cfg["h"], cfg["V"], bias=False)

    def forward(self, ids):
        x = self.tok_embeddings(ids)
        x = x + self.attention(self.attention_norm(x))
        x = x + self.feed_forward(self.ffn_norm(x))
        return self.output(self.norm(x))


NAMES = {
    "tok_embeddings.weight": "emb", "attention_norm.weight": "ln1_w", "attention_norm.bias": "ln1_b",
    "attention.wq.weight": "wq", "attention.wk.weight": "wk", "attention.wv.weight": "wv", "attention.wo.weight": "wo",
    "ffn_norm.weight": "ln2_w", "ffn_norm.bias": "ln2_b", "feed_forward.w1.weight": "w1", "feed_forward.w2.weight": "w2",
    "norm.weight": "lnf_w", "norm.bias": "lnf_b", "output.weight": "wout",
}


def plan(sp):
    if not sp:  # Megatron's TP: replicated activations between the blocks
        return {
            "tok_embeddings": RowwiseParallel(input_layouts=Replicate()),
            "attention.wq": ColwiseParallel(), "attention.wk": ColwiseParallel(), "attention.wv": ColwiseParallel(),
            "attention.wo": RowwiseParallel(),
            "feed_forward.w1": ColwiseParallel(), "feed_forward.w2": RowwiseParallel(),
            "output": ColwiseParallel(use_local_output=False),
        }
    seq = Shard(0)  # [s, b, h] layout: the sequence is dimension 0
    return {
        "tok_embeddings": RowwiseParallel(input_layouts=Replicate(), output_layouts=seq),
        "attention_norm": SequenceParallel(sequence_dim=0),
        "attention": PrepareModuleInput(input_layouts=(seq,), desired_input_layouts=(Replicate(),)),
        "attention.wq": ColwiseParallel(), "attention.wk": ColwiseParallel(), "attention.wv": ColwiseParallel(),
        "attention.wo": RowwiseParallel(output_layouts=seq),
        "ffn_norm": SequenceParallel(sequence_dim=0),
        "feed_forward": PrepareModuleInput(input_layouts=(seq,), desired_input_layouts=(Replicate(),)),
        "feed_forward.w1": ColwiseParallel(), "feed_forward.w2": RowwiseParallel(output_layouts=seq),
        "norm": SequenceParallel(sequence_dim=0),
        "output": ColwiseParallel(input_layouts=seq, use_local_output=False),
    }


class CollectiveLog(TorchDispatchMode):
    OPS = {"all_reduce": "all_reduce", "all_gather_into_tensor": "all_gather", "reduce_scatter_tensor": "reduce_scatter"}

    def __init__(self):
        super().__init__()
        self.phase, self.calls = "fwd", []

    def __torch_dispatch__(self, func, types, a=(), kw=None):
        name = func._overloadpacket.__name__
        if func.namespace in ("_c10d_functional", "c10d_functional") and name in self.OPS:
            self.calls.append({"phase": self.phase, "op": self.OPS[name], "shape": list(a[0].shape)})
        return func(*a, **(kw or {}))


# Reference gradients.
ref = {k: v.clone().requires_grad_(True) for k, v in full.items()}
ref_loss = L.reference_forward(ref, ids, target, cfg)
ref_loss.backward()

out = {"t": t, "modes": {}}
for sp in (False, True):
    torch.manual_seed(0)
    model = Model()
    with torch.no_grad():
        for n, prm in model.named_parameters():
            prm.copy_(full[NAMES[n]])
    model = parallelize_module(model, mesh, plan(sp))
    log = CollectiveLog()
    counts = CommDebugMode()  # also sees loss_parallel's funcol calls, which the dispatch log does not
    dist.barrier()
    w0 = L._wchar()
    with counts, log, loss_parallel():
        logits = model(ids)
        loss = F.cross_entropy(logits.flatten(0, 1), target.flatten(0, 1))
        fwd_counts = {getattr(k, "__name__", str(k)): v for k, v in counts.get_comm_counts().items()}
        w1 = L._wchar()
        log.phase = "bwd"
        loss.backward()
    w2 = L._wchar()
    all_counts = {getattr(k, "__name__", str(k)): v for k, v in counts.get_comm_counts().items()}
    grads = {
        n: {
            "param": str(getattr(prm, "placements", "plain tensor")),
            "grad": str(getattr(prm.grad, "placements", "plain tensor")),
            "param_local_shape": list(prm.to_local().shape if hasattr(prm, "to_local") else prm.shape),
            "grad_local_shape": list(prm.grad.to_local().shape if hasattr(prm.grad, "to_local") else prm.grad.shape),
        }
        for n, prm in model.named_parameters()
    }
    err = 0.0
    for n, prm in model.named_parameters():
        g = prm.grad.full_tensor() if hasattr(prm.grad, "full_tensor") else prm.grad
        err = max(err, (g - ref[NAMES[n]].grad).abs().max().item())
    lv = loss.full_tensor().item() if hasattr(loss, "full_tensor") else loss.item()
    out["modes"]["sp" if sp else "tp"] = {
        "loss_err": abs(lv - ref_loss.item()), "grad_err": err,
        "gloo_bytes_fwd": w1 - w0, "gloo_bytes_bwd": w2 - w1, "collectives": log.calls,
        "comm_counts_fwd": fwd_counts, "comm_counts_fwd_bwd": all_counts, "grad_placements": grads,
    }

if rank == 0:
    with open(args.out, "w") as fh:
        json.dump(out, fh, indent=1)
    for m, r in out["modes"].items():
        seq = " ".join(f"{c['phase']}:{c['op']}{c['shape']}" for c in r["collectives"])
        print(f"dtensor t={t} {m}: loss err {r['loss_err']:.1e} grad err {r['grad_err']:.1e} gloo fwd {r['gloo_bytes_fwd']} bwd {r['gloo_bytes_bwd']}\n  {seq}")
        print("  counts fwd", r["comm_counts_fwd"], "fwd+bwd", r["comm_counts_fwd_bwd"])
        for n, gp in r["grad_placements"].items():
            if gp["param"] != gp["grad"]:
                print("  grad placement differs:", n, gp)
dist.destroy_process_group()
