"""Does an asynchronous FSDP2 all-gather overlap computation on CPU?

Run from notes/, under the shared benchmark lock:
  OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 -m torch.distributed.run \
    --nproc_per_node 4 content/ml/training-systems/distributed/zero-and-fsdp/fsdp_overlap.py \
    --mode <sync|explicit|explicit_async> --seed <s> --out <file.json>

gloo executes a collective on a worker thread. A synchronous call blocks the
calling thread until it finishes; with async_op=True the call returns a Work
and the calling thread can compute while the worker thread moves bytes. On a
GPU, FSDP2 gets the same effect from separate CUDA streams; on CPU there are no
streams, so overlap is possible only through async_op.

Modes (fully_shard on each of 8 blocks, reshard_after_forward=True):
  sync            FSDP defaults
  explicit        set_modules_to_forward_prefetch / _backward_prefetch with
                  the neighbouring block, synchronous all-gathers
  explicit_async  the same, with every parameter group's unshard_async_op set,
                  so each prefetched all-gather is issued with async_op=True
                  and waited on in the target block's pre-forward/pre-backward

For each measured step the script records the step time, the forward time and
the time the main thread spent inside all-gather calls and all-gather waits.
"""

import argparse
import json
import pathlib
import time

import torch
import torch.distributed as dist
import torch.nn as nn
from torch.distributed.device_mesh import init_device_mesh
from torch.distributed.fsdp import fully_shard
import torch.distributed.fsdp._fully_shard._fsdp_param_group as pg_mod
from torch.distributed.fsdp._fully_shard._fsdp_collectives import DefaultAllGather

D, H, L, TOK = 512, 2048, 8, 2048
AG_TIME = [0.0]


class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln = nn.LayerNorm(D)
        self.fc1 = nn.Linear(D, H)
        self.fc2 = nn.Linear(H, D)

    def forward(self, x):
        return x + self.fc2(torch.relu(self.fc1(self.ln(x))))


class TimedAllGather(DefaultAllGather):
    def __call__(self, output_tensor, input_tensor, group, async_op=False):
        t = time.perf_counter()
        w = super().__call__(output_tensor, input_tensor, group, async_op)
        AG_TIME[0] += time.perf_counter() - t
        return w


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["sync", "explicit", "explicit_async"], required=True)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--steps", type=int, default=8)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    torch.set_num_threads(1)
    dist.init_process_group("gloo")
    rank, world = dist.get_rank(), dist.get_world_size()
    mesh = init_device_mesh("cpu", (world,))
    torch.manual_seed(a.seed)
    model = nn.Sequential(*[Block() for _ in range(L)])
    blocks = list(model)
    for b in blocks:
        fully_shard(b, mesh=mesh, reshard_after_forward=True)
    fully_shard(model, mesh=mesh)
    for m in blocks + [model]:
        m.set_custom_all_gather(TimedAllGather())
    if a.mode != "sync":
        for i, b in enumerate(blocks):
            if i + 1 < L:
                b.set_modules_to_forward_prefetch([blocks[i + 1]])
            if i > 0:
                b.set_modules_to_backward_prefetch([blocks[i - 1]])
    if a.mode == "explicit_async":
        for m in blocks:
            for g in m._get_fsdp_state()._fsdp_param_groups:
                g.unshard_async_op = True

    # time spent blocked in wait_for_unshard (includes Work.wait for async ops)
    wait_time = [0.0]
    orig_wait = pg_mod.FSDPParamGroup.wait_for_unshard

    def wait_for_unshard(self):
        t = time.perf_counter()
        r = orig_wait(self)
        wait_time[0] += time.perf_counter() - t
        return r

    pg_mod.FSDPParamGroup.wait_for_unshard = wait_for_unshard

    opt = torch.optim.SGD(model.parameters(), lr=1e-3)
    g = torch.Generator().manual_seed(a.seed * 100 + rank)
    rows = []
    for step in range(2 + a.steps):
        x = torch.randn(TOK, D, generator=g)
        dist.barrier()
        AG_TIME[0] = wait_time[0] = 0.0
        t0 = time.perf_counter()
        y = model(x)
        t1 = time.perf_counter()
        y.square().mean().backward()
        opt.step()
        opt.zero_grad()
        t2 = time.perf_counter()
        if step >= 2:
            rows.append({"step_s": t2 - t0, "fwd_s": t1 - t0, "ag_call_s": AG_TIME[0], "ag_wait_s": wait_time[0]})
    out = [None] * world
    dist.all_gather_object(out, rows)
    if rank == 0:
        pathlib.Path(a.out).write_text(json.dumps({"mode": a.mode, "seed": a.seed, "torch": torch.__version__,
                                                   "d": D, "hidden": H, "blocks": L, "tokens_per_rank": TOK,
                                                   "ranks": out}))
        import statistics as st
        print(a.mode, a.seed, "step", round(st.mean(r["step_s"] for r in out[0]), 4),
              "fwd", round(st.mean(r["fwd_s"] for r in out[0]), 4))
    dist.destroy_process_group()


if __name__ == "__main__":
    main()
