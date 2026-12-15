"""Correctness, bytes and work of context-parallel attention on N gloo processes.

    OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 cp_measure.py --out measure.json

For every scheme the script compares the local output and the gradients of
Q, K and V with single-process attention under autograd (max absolute error
over all ranks), counts the payload bytes each rank receives per operation
against the closed forms, and records the score entries each rank computes at
every ring step.
"""

from __future__ import annotations

import argparse
import json
import math

import torch
import torch.distributed as dist

import cp_attention as cpa

S, HQ, HKV, D = 1024, 8, 4, 16
DOCS = [96, 352, 64, 512]  # multiples of 2N = 8, so per-document zigzag applies


def formulas(scheme: str, N: int, e: int, hq: int = HQ, hkv: int = HKV) -> dict[str, int]:
    c = S // N
    kv = c * 2 * hkv * D * e  # local K and V together
    if scheme == "ring":
        return {"fwd_kv": (N - 1) * kv, "bwd_kv": (N - 1) * kv, "bwd_dkv": N * kv}
    if scheme == "allgather":
        one = (N - 1) * c * hkv * D * e
        return {"k_fwd": one, "v_fwd": one, "k_bwd": one, "v_bwd": one}
    if scheme == "ulysses":
        f = lambda h: (N - 1) * c * h * D * e // N  # noqa: E731
        return {"q_fwd": f(hq), "k_fwd": f(hkv), "v_fwd": f(hkv), "o_fwd": f(hq), "q_bwd": f(hq), "k_bwd": f(hkv), "v_bwd": f(hkv), "o_bwd": f(hq)}
    raise ValueError(scheme)


def run(comm, scheme, layout_kind, causal, docs, dtype, seed=0, hkv=HKV):
    N, r = comm.N, comm.rank
    gen = torch.Generator().manual_seed(seed)
    q = torch.randn(S, HQ, D, generator=gen, dtype=torch.float64)
    k = torch.randn(S, hkv, D, generator=gen, dtype=torch.float64)
    v = torch.randn(S, hkv, D, generator=gen, dtype=torch.float64)
    G = torch.randn(S, HQ, D, generator=gen, dtype=torch.float64)  # dL/dO for L = sum(O * G)
    doc = cpa.doc_ids(S, docs)

    # Reference in float64 with autograd.
    qr, kr, vr = (t.clone().requires_grad_() for t in (q, k, v))
    ref = cpa.reference(qr, kr, vr, causal, doc)
    (ref * G).sum().backward()

    lay = cpa.layout(layout_kind, S, N, docs)
    pos = torch.tensor(lay[r])
    flat = [p for rr in lay for p in rr]
    ql, kl, vl, Gl = (t[pos].to(dtype) for t in (q, k, v, G))
    comm.reset()
    steps = None
    if scheme == "ring":
        out, lse, steps = cpa.ring_forward(comm, ql, kl, vl, pos, lay, causal, doc)
        dq, dk, dv = cpa.ring_backward(comm, ql, kl, vl, out, lse, Gl, pos, lay, causal, doc)
        work = sum(s["entries"] for s in steps) * HQ
    else:
        ql, kl, vl = (t.clone().requires_grad_() for t in (ql, kl, vl))
        if scheme == "ulysses":
            out, work = cpa.ulysses(comm, ql, kl, vl, flat, causal, doc)
        else:
            out, entries = cpa.allgather_kv(comm, ql, kl, vl, pos, flat, causal, doc)
            work = entries * HQ
        (out * Gl).sum().backward()
        dq, dk, dv = ql.grad, kl.grad, vl.grad
    errs = torch.tensor(
        [
            (out.double() - ref.detach()[pos]).abs().max().item(),
            (dq.double() - qr.grad[pos]).abs().max().item(),
            (dk.double() - kr.grad[pos]).abs().max().item(),
            (dv.double() - vr.grad[pos]).abs().max().item(),
        ],
        dtype=torch.float64,
    )
    dist.all_reduce(errs, op=dist.ReduceOp.MAX)
    e = torch.empty((), dtype=dtype).element_size()
    rec = {"recv_bytes": dict(comm.recv_bytes), "work": work, "steps": steps}
    gathered = [None] * N
    dist.all_gather_object(gathered, rec)
    expect = formulas(scheme, N, e, hkv=hkv)
    return {
        "scheme": scheme,
        "layout": layout_kind,
        "mask": ("document" if docs else "causal") if causal else "none",
        "dtype": str(dtype).replace("torch.", ""),
        "max_abs_err": dict(zip(["out", "dq", "dk", "dv"], errs.tolist())),
        "recv_bytes_per_rank": [g["recv_bytes"] for g in gathered],
        "formula_bytes": expect,
        "bytes_match": all(g["recv_bytes"] == expect for g in gathered),
        "work_per_rank": [g["work"] for g in gathered],
        "steps_per_rank": [g["steps"] for g in gathered] if scheme == "ring" else None,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    dist.init_process_group("gloo")
    comm = cpa.Comm()
    torch.set_num_threads(1)
    cases = [
        ("ring", "contiguous", False, None, torch.float64),
        ("ring", "contiguous", True, None, torch.float64),
        ("ring", "zigzag", True, None, torch.float64),
        ("ring", "striped", True, None, torch.float64),
        ("ring", "zigzag", True, None, torch.float32),
        ("ring", "contiguous", True, DOCS, torch.float64),
        ("ring", "zigzag", True, DOCS, torch.float64),
        ("ring", "perdoc-zigzag", True, DOCS, torch.float64),
        ("ulysses", "contiguous", True, None, torch.float64),
        ("ulysses", "contiguous", True, DOCS, torch.float64),
        ("allgather", "zigzag", True, None, torch.float64),
        ("allgather", "zigzag", True, DOCS, torch.float64),
        ("allgather", "perdoc-zigzag", True, DOCS, torch.float64),
    ]
    results = []
    for scheme, lay, causal, docs, dtype in cases:
        res = run(comm, scheme, lay, causal, docs, dtype)
        results.append(res)
        if comm.rank == 0:
            w = res["work_per_rank"]
            print(
                f"{scheme:9s} {lay:13s} {res['mask']:8s} {res['dtype']:7s} err out {res['max_abs_err']['out']:.1e} "
                f"dq {res['max_abs_err']['dq']:.1e} dk {res['max_abs_err']['dk']:.1e} dv {res['max_abs_err']['dv']:.1e} "
                f"bytes_ok {res['bytes_match']} work {w} max/mean {max(w) / (sum(w) / len(w)):.3f}",
                flush=True,
            )
    # The head-count limit of Ulysses: two kv heads cannot be split four ways.
    try:
        run(comm, "ulysses", "contiguous", True, None, torch.float64, hkv=2)
        limit = "no error"
    except ValueError as exc:
        limit = str(exc)
    if comm.rank == 0:
        print("ulysses with 2 kv heads on 4 ranks:", limit)
        meta = {"S": S, "Hq": HQ, "Hkv": HKV, "D": D, "docs": DOCS, "N": comm.N, "torch": torch.__version__}
        with open(args.out, "w") as f:
            json.dump({"meta": meta, "results": results, "ulysses_head_limit": limit}, f, indent=1)
    dist.destroy_process_group()


if __name__ == "__main__":
    main()
