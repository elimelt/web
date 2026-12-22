"""Wall time of causal ring-attention forward passes under three token layouts.

    flock /tmp/dt-bench.lock env OMP_NUM_THREADS=1 \
        python3 -m torch.distributed.run --nproc_per_node 4 cp_timing.py --out timing.json

The kernel is tiled like FlashAttention: each rank splits its (local Q, held
K/V) block into T x T tiles in local order and computes only the tiles that
hold at least one unmasked entry, with the online-softmax recurrence across
tiles. The K/V exchange for the next step is posted before the current step's
compute. One process per rank, one thread each, float32.
"""

from __future__ import annotations

import argparse
import json
import math
import time

import torch
import torch.distributed as dist

import cp_attention as cpa

S, H, D, T = 8192, 8, 64, 256
REPEATS = 7


def tiled_ring_forward(comm, q, k, v, qpos, lay, doc):
    N, r = comm.N, comm.rank
    c = q.shape[0]
    scale = 1.0 / math.sqrt(D)
    nt = c // T
    acc = [torch.zeros(T, H, D) for _ in range(nt)]
    mx = [torch.full((H, T), float("-inf")) for _ in range(nt)]
    l = [torch.zeros(H, T) for _ in range(nt)]
    kv = torch.cat([k.flatten(), v.flatten()])
    busy = 0.0
    tiles = 0
    for i in range(N):
        src = (r - i) % N
        if i < N - 1:
            _, wait = comm.ring_exchange(kv, "fwd_kv")
        t0 = time.perf_counter()
        kk = kv[: k.numel()].reshape(k.shape)
        vv = kv[k.numel():].reshape(v.shape)
        m = cpa.mask_for(qpos, torch.tensor(lay[src]), True, doc)
        for a in range(nt):
            for b in range(nt):
                mt = m[a * T : (a + 1) * T, b * T : (b + 1) * T]
                if not bool(mt.any()):
                    continue
                tiles += 1
                qa = q[a * T : (a + 1) * T]
                s = torch.einsum("qhd,khd->hqk", qa, kk[b * T : (b + 1) * T]) * scale
                if not bool(mt.all()):
                    s = s.masked_fill(~mt, float("-inf"))
                new = torch.maximum(mx[a], s.amax(-1))
                safe = torch.where(torch.isinf(new), torch.zeros_like(new), new)
                alpha = torch.exp(mx[a] - safe)
                p = torch.exp(s - safe[..., None])
                l[a] = l[a] * alpha + p.sum(-1)
                acc[a] = acc[a] * alpha.t()[..., None] + torch.einsum("hqk,khd->qhd", p, vv[b * T : (b + 1) * T])
                mx[a] = new
        busy += time.perf_counter() - t0
        if i < N - 1:
            kv = wait()
    out = torch.cat([acc[a] / l[a].t()[..., None] for a in range(nt)])
    return out, busy, tiles


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    dist.init_process_group("gloo")
    torch.set_num_threads(1)
    comm = cpa.Comm()
    N, r = comm.N, comm.rank
    gen = torch.Generator().manual_seed(1)
    q = torch.randn(S, H, D, generator=gen)
    k = torch.randn(S, H, D, generator=gen)
    v = torch.randn(S, H, D, generator=gen)
    doc = torch.zeros(S, dtype=torch.long)
    rows = []
    for rep in range(REPEATS + 1):  # the first round is warm-up
        for kind in ("contiguous", "zigzag", "striped"):
            lay = cpa.layout(kind, S, N)
            pos = torch.tensor(lay[r])
            ql, kl, vl = q[pos], k[pos], v[pos]
            dist.barrier()
            t0 = time.perf_counter()
            out, busy, tiles = tiled_ring_forward(comm, ql, kl, vl, pos, lay, doc)
            dist.barrier()
            wall = time.perf_counter() - t0
            info = [None] * N
            dist.all_gather_object(info, {"busy": busy, "tiles": tiles})
            if r == 0 and rep > 0:
                rows.append({"layout": kind, "repeat": rep, "wall_s": wall, "busy_s": [x["busy"] for x in info], "tiles": [x["tiles"] for x in info]})
                print(f"{kind:10s} rep {rep} wall {wall:.3f} s busy {[round(x['busy'], 3) for x in info]} tiles {[x['tiles'] for x in info]}", flush=True)
    if r == 0:
        with open(args.out, "w") as f:
            json.dump({"S": S, "H": H, "D": D, "T": T, "N": N, "dtype": "float32", "rows": rows}, f, indent=1)
    dist.destroy_process_group()


if __name__ == "__main__":
    main()
