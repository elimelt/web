"""Run one torch.distributed.pipelining schedule on 4 CPU ranks and record
what every rank did.

Launched by run_all.sh as

  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 \
      pp_bench.py --schedule <name> --out <dir> [--repeats N] [--check]

The model is a stack of 16 identical pre-LayerNorm MLP blocks
(x + W2 gelu(W1 LN(x)), width h, hidden 4h). Single-stage schedules give each
rank 4 consecutive blocks; two-stage schedules split the model into 8 stages
of 2 blocks and place them looped (rank r holds stages r and r + 4) or in a V
(rank r holds stages r and 7 - r), as the schedule requires.

Instrumentation (no change to the schedule's code):
  * each PipelineStage's forward_one_chunk, backward_one_chunk and
    backward_weight_one_chunk are wrapped to record (action, stage,
    microbatch, start, end) with time.perf_counter (CLOCK_MONOTONIC, shared by
    the four processes);
  * torch.distributed.pipelining.schedules._wait_batch_p2p, through which
    every send and receive wait of every schedule passes, is wrapped to record
    the time spent blocked;
  * schedules._batch_p2p is wrapped to count the bytes each rank posts in
    isend operations;
  * saved_tensors_hooks around every forward track the bytes of tensors that
    autograd saves for backward (unique storages, parameters excluded), and
    the output-gradient tensors that the input/weight split keeps between an
    I action and its W action, so the live activation bytes on each rank are
    known after every action.

--check runs one step in float64 and compares every parameter gradient on
every rank with a single-process reference computed from the same seed.
"""

import argparse
import json
import os
import pathlib
import time
import weakref

import torch
import torch.distributed as dist
import torch.nn as nn
import torch.nn.functional as Fn
from torch.distributed.pipelining import (
    PipelineStage,
    Schedule1F1B,
    ScheduleDualPipeV,
    ScheduleGPipe,
    ScheduleInterleaved1F1B,
    ScheduleInterleavedZeroBubble,
    ScheduleLoopedBFS,
    ScheduleZBVZeroBubble,
)
from torch.distributed.pipelining import schedules as S

P = 4  # pipeline ranks
LAYERS = 16
H = 256
MB_BATCH, SEQ = 4, 64  # one microbatch is 4 x 64 tokens

# name -> (class, stages per rank, placement)
SCHEDULES = {
    "gpipe": (ScheduleGPipe, 1, "loop"),
    "1f1b": (Schedule1F1B, 1, "loop"),
    "zb1p": (ScheduleInterleavedZeroBubble, 1, "loop"),
    "interleaved": (ScheduleInterleaved1F1B, 2, "loop"),
    "loopedbfs": (ScheduleLoopedBFS, 2, "loop"),
    "interleavedzb": (ScheduleInterleavedZeroBubble, 2, "loop"),
    "zbv": (ScheduleZBVZeroBubble, 2, "v"),
    "dualpipev": (ScheduleDualPipeV, 2, "v"),
}


class Block(nn.Module):
    def __init__(self, h):
        super().__init__()
        self.ln = nn.LayerNorm(h)
        self.fc1 = nn.Linear(h, 4 * h)
        self.fc2 = nn.Linear(4 * h, h)

    def forward(self, x):
        return x + self.fc2(Fn.gelu(self.fc1(self.ln(x))))


VOCAB = 2048  # LM-head width for --head; 2 h V = 16 h^2, one block's matmul FLOPs


def full_model(dtype, layers=LAYERS, head=False):
    torch.manual_seed(0)
    mods = [Block(H) for _ in range(layers)]
    if head:
        mods.append(nn.Linear(H, VOCAB, bias=False))
    return nn.Sequential(*mods).to(dtype)


def stage_ids(rank, v, placement):
    n = P * v
    if v == 1:
        return [rank]
    if placement == "loop":
        return [rank + k * P for k in range(v)]
    return [rank, n - 1 - rank]


def loss_fn(out, target):
    if target.dtype == torch.long:  # LM head: cross entropy over VOCAB classes
        return Fn.cross_entropy(out.flatten(0, 1), target.flatten())
    return Fn.mse_loss(out, target)


class Recorder:
    def __init__(self):
        self.events = []  # [kind, stage, mb, t0, t1]
        self.waits = []  # [t0, t1]
        self.mem = []  # [t, live_bytes] after each action
        self.send_bytes = 0
        self.live = {}  # storage ptr -> [refcount, nbytes]
        self.live_bytes = 0
        self.pending_w = {}  # (stage, mb) -> bytes of output grads kept for W
        self.param_ptrs = set()
        self.on = False

    def total(self):
        return self.live_bytes + sum(self.pending_w.values())


REC = Recorder()


class _Holder:
    __slots__ = ("t", "key", "__weakref__")

    def __init__(self, t, key):
        self.t = t
        self.key = key

    def __del__(self):
        if self.key is None:
            return
        ent = REC.live.get(self.key)
        if ent is None:
            return
        ent[0] -= 1
        if ent[0] == 0:
            REC.live_bytes -= ent[1]
            del REC.live[self.key]


def pack(t):
    st = t.untyped_storage()
    key = st.data_ptr()
    if key in REC.param_ptrs or st.nbytes() == 0:
        return _Holder(t, None)
    ent = REC.live.get(key)
    if ent is None:
        REC.live[key] = [1, st.nbytes()]
        REC.live_bytes += st.nbytes()
    else:
        ent[0] += 1
    return _Holder(t, key)


def unpack(h):
    return h.t


def instrument(stage):
    f0, b0, w0 = stage.forward_one_chunk, stage.backward_one_chunk, stage.backward_weight_one_chunk
    sid = stage.stage_index

    def fwd(mb, *a, **k):
        t0 = time.perf_counter()
        with torch.autograd.graph.saved_tensors_hooks(pack, unpack):
            out = f0(mb, *a, **k)
        t1 = time.perf_counter()
        REC.events.append(["F", sid, mb, t0, t1])
        REC.mem.append([t1, REC.total()])
        return out

    def bwd(mb, loss=None, full_backward=True, last_backward=False):
        t0 = time.perf_counter()
        b0(mb, loss=loss, full_backward=full_backward, last_backward=last_backward)
        t1 = time.perf_counter()
        if not full_backward:
            st = stage.backward_state.get(mb)
            nb = 0
            if st is not None and st[1] is not None:
                for g in st[1]:
                    for gt in g.get("grads") or []:
                        for x in gt or ():
                            if isinstance(x, torch.Tensor):
                                nb += x.untyped_storage().nbytes()
            REC.pending_w[(sid, mb)] = nb
        REC.events.append(["B" if full_backward else "I", sid, mb, t0, t1])
        REC.mem.append([t1, REC.total()])

    def wgt(mb, last_backward=False):
        t0 = time.perf_counter()
        w0(mb, last_backward=last_backward)
        t1 = time.perf_counter()
        REC.pending_w.pop((sid, mb), None)
        REC.events.append(["W", sid, mb, t0, t1])
        REC.mem.append([t1, REC.total()])

    stage.forward_one_chunk = fwd
    stage.backward_one_chunk = bwd
    stage.backward_weight_one_chunk = wgt


_orig_wait = S._wait_batch_p2p
_orig_batch = S._batch_p2p


def _wait(work):
    t0 = time.perf_counter()
    r = _orig_wait(work)
    if REC.on:
        REC.waits.append([t0, time.perf_counter()])
    return r


def _batch(ops, desc=None):
    if REC.on:
        for op in ops:
            if op.op in (dist.isend,):
                REC.send_bytes += op.tensor.numel() * op.tensor.element_size()
    return _orig_batch(ops, desc)


S._wait_batch_p2p = _wait
S._batch_p2p = _batch


def action_lists(sched, single):
    """The schedule's own compute order per rank, as strings like 3F1."""
    order = sched._get_pipeline_order() if single else sched.pipeline_order
    out = {}
    for r, acts in order.items():
        seq = []
        for a in acts:
            if a is None:
                continue
            subs = a.sub_actions if a.sub_actions is not None else (a,)
            for s in subs:
                if s.computation_type.value in ("F", "I", "W", "B"):
                    seq.append(f"{s.stage_index}{s.computation_type.value}{s.microbatch_index}")
        out[int(r)] = seq
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--schedule", required=True, choices=list(SCHEDULES))
    ap.add_argument("--m", type=int, default=8)
    ap.add_argument("--repeats", type=int, default=5)
    ap.add_argument("--warmup", type=int, default=2)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--out", required=True)
    ap.add_argument("--layout", default=None,
                    help="blocks per stage for single-stage schedules, e.g. 4,4,4,3")
    ap.add_argument("--head", action="store_true", help="put a %d-wide LM head on the last stage" % VOCAB)
    ap.add_argument("--tag", default="")
    args = ap.parse_args()

    dist.init_process_group("gloo")
    rank = dist.get_rank()
    assert dist.get_world_size() == P
    torch.set_num_threads(1)
    cls, v, placement = SCHEDULES[args.schedule]
    dtype = torch.float64 if args.check else torch.float32
    n_stages = P * v
    per = LAYERS // n_stages
    layout = [int(c) for c in args.layout.split(",")] if args.layout else [per] * n_stages
    assert len(layout) == n_stages
    nlayers = sum(layout)
    model = full_model(dtype, nlayers, args.head)
    bounds = [sum(layout[:k]) for k in range(n_stages + 1)]
    bounds[-1] += 1 if args.head else 0
    mine = stage_ids(rank, v, placement)
    stages = []
    for s in mine:
        sub = nn.Sequential(*[model[i] for i in range(bounds[s], bounds[s + 1])])
        st = PipelineStage(sub, s, n_stages, torch.device("cpu"))
        instrument(st)
        stages.append(st)
    for st in stages:
        for prm in st.submod.parameters():
            REC.param_ptrs.add(prm.untyped_storage().data_ptr())
    single = v == 1 and cls in (ScheduleGPipe, Schedule1F1B)
    sched = cls(stages[0], args.m, loss_fn=loss_fn) if single else cls(stages, args.m, loss_fn=loss_fn)

    g = torch.Generator().manual_seed(1)
    x = torch.randn(args.m * MB_BATCH, SEQ, H, generator=g, dtype=dtype)
    if args.head:
        y = torch.randint(0, VOCAB, (args.m * MB_BATCH, SEQ), generator=g)
    else:
        y = torch.randn(args.m * MB_BATCH, SEQ, H, generator=g, dtype=dtype)
    has_first = 0 in mine
    has_last = n_stages - 1 in mine

    def one_step():
        for st in stages:
            st.submod.zero_grad(set_to_none=True)
        losses = [] if has_last else None
        a = (x,) if has_first else ()
        kw = {"target": y, "losses": losses} if has_last else {}
        sched.step(*a, **kw)
        return losses

    outdir = pathlib.Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    if args.check:
        losses = one_step()
        ref = full_model(dtype, nlayers, args.head)
        ref_loss = 0.0
        for k in range(args.m):
            sl = slice(k * MB_BATCH, (k + 1) * MB_BATCH)
            lk = loss_fn(ref(x[sl]), y[sl]) / args.m
            lk.backward()
            ref_loss += lk.item()
        ref2 = full_model(dtype, nlayers, args.head)
        loss_fn(ref2(x), y).backward()  # whole batch at once, no microbatching
        worst = 0.0
        worst_full = 0.0
        scale = 0.0
        for s, st in zip(mine, stages):
            for j, blk in enumerate(st.submod):
                rb = ref[bounds[s] + j]
                rb2 = ref2[bounds[s] + j]
                for (n, p_), (_, q), (_, q2) in zip(blk.named_parameters(), rb.named_parameters(), rb2.named_parameters()):
                    worst = max(worst, (p_.grad - q.grad).abs().max().item())
                    worst_full = max(worst_full, (p_.grad - q2.grad).abs().max().item())
                    scale = max(scale, q.grad.abs().max().item())
        res = {"rank": rank, "schedule": args.schedule, "max_abs_grad_diff": worst,
               "max_abs_grad_diff_fullbatch": worst_full, "max_abs_grad": scale}
        if has_last:
            res["loss"] = sum(l.item() for l in losses) / args.m
            res["ref_loss"] = ref_loss
        allres = [None] * P
        dist.all_gather_object(allres, res)
        if rank == 0:
            (outdir / f"check-{args.schedule}{args.tag}.json").write_text(json.dumps(allres, indent=1))
        dist.destroy_process_group()
        return

    for _ in range(args.warmup):
        one_step()
    runs = []
    for rep in range(args.repeats):
        REC.events.clear(); REC.waits.clear(); REC.mem.clear(); REC.send_bytes = 0
        base = REC.total()
        dist.barrier()
        REC.on = True
        t_start = time.perf_counter()
        one_step()
        t_end = time.perf_counter()
        REC.on = False
        runs.append({
            "t_start": t_start, "t_end": t_end, "events": list(REC.events), "waits": list(REC.waits),
            "mem": [[t, b - base] for t, b in REC.mem], "send_bytes": REC.send_bytes,
        })
        dist.barrier()
    # one microbatch's saved activation bytes for one stage of this rank's size
    allruns = [None] * P
    dist.all_gather_object(allruns, runs)
    if rank == 0:
        # Times in ms relative to the earliest rank's start of the same repeat.
        for rep in range(args.repeats):
            t0 = min(allruns[r][rep]["t_start"] for r in range(P))
            ms = lambda t: round((t - t0) * 1e3, 3)
            for r in range(P):
                run = allruns[r][rep]
                run["t_start"], run["t_end"] = ms(run["t_start"]), ms(run["t_end"])
                run["events"] = [[k, s, mb, ms(a), ms(b)] for k, s, mb, a, b in run["events"]]
                run["waits"] = [[ms(a), ms(b)] for a, b in run["waits"]]
                run["mem"] = [[ms(t), b] for t, b in run["mem"]]
        out = {
            "schedule": args.schedule, "p": P, "m": args.m, "v": v, "placement": placement,
            "layers": nlayers, "layout": layout, "head": args.head, "h": H, "microbatch": [MB_BATCH, SEQ],
            "torch": torch.__version__, "actions": action_lists(sched, single),
            "stage_to_rank": {s: r for r in range(P) for s in stage_ids(r, v, placement)},
            "runs": allruns,  # [rank][repeat]
        }
        (outdir / f"run-{args.schedule}-m{args.m}{args.tag}.json").write_text(json.dumps(out))
    dist.destroy_process_group()


if __name__ == "__main__":
    main()
