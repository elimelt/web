"""Record what FSDP2 does during one training step, rank by rank.

Run from notes/ (4 processes, gloo, CPU):
  OMP_NUM_THREADS=1 python3 -m torch.distributed.run --nproc_per_node 4 \
    content/ml/training-systems/distributed/zero-and-fsdp/fsdp_trace.py \
    --reshard true --prefetch default --out <file.json>

The model is an embedding, four residual MLP blocks and an output head.
fully_shard is applied to each block and then to the root (embedding, final
LayerNorm and head). The script trains two steps and records the second:

- every all-gather and reduce-scatter FSDP issues (through custom Comm objects
  installed with set_custom_all_gather / set_custom_reduce_scatter, which
  delegate to the same dist.all_gather_single / dist.reduce_scatter_single
  calls as FSDP's defaults), with element counts, dtype, process group and
  the bytes the process wrote to its sockets during the call (wchar in
  /proc/self/io);
- the copy-out that makes a unit's parameters usable, and each reshard;
- the start and end of each module's forward and backward computation;
- after every event, the parameter memory the rank holds: sharded parameter
  storage, unsharded parameter storage (FSDP frees it by resizing the storage
  to 0 bytes), and the flat all-gather buffers that are still alive.

--prefetch off      disables backward prefetching (each block's backward
                    prefetch list is set to the block itself, a no-op)
--prefetch default  FSDP's defaults (implicit forward, reverse-post-forward
                    backward prefetch of one unit)
--prefetch explicit set_modules_to_forward_prefetch([next block]) and
                    set_modules_to_backward_prefetch([previous block])
--prefetch explicit2  the same with lists of two blocks
--reshard 2         after the forward, keep each block sharded over 2 ranks
--units split       wrap with shard_units.py, the listing printed in the note:
                    the embedding and the head are units of their own
--vocab N           vocabulary size (a large one makes the root the largest unit)
--mesh hsdp         a 2x2 mesh (replicate, shard): HSDP
--mp bf16 / bf16r   MixedPrecisionPolicy(param_dtype=bf16) with reduce_dtype
                    None or bf16

It also checks that the trained parameters match a single-process model
trained on the concatenation of all ranks' batches.
"""

import argparse
import json
import pathlib
import time

import torch
import torch.distributed as dist
import torch.nn as nn
from torch.distributed.device_mesh import init_device_mesh
from torch.distributed.fsdp import MixedPrecisionPolicy, fully_shard
from torch.distributed.fsdp._fully_shard._fsdp_collectives import (
    DefaultAllGather,
    DefaultReduceScatter,
)
from torch.distributed.fsdp._fully_shard._fsdp_param_group import FSDPParamGroup

from shard_units import shard

VOCAB, D, H, L, SEQ, BATCH = 250, 128, 512, 4, 32, 4


class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln = nn.LayerNorm(D)
        self.fc1 = nn.Linear(D, H)
        self.fc2 = nn.Linear(H, D)

    def forward(self, x):
        return x + self.fc2(torch.relu(self.fc1(self.ln(x))))


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.emb = nn.Embedding(VOCAB, D)
        self.blocks = nn.ModuleList(Block() for _ in range(L))
        self.ln_f = nn.LayerNorm(D)
        self.head = nn.Linear(D, VOCAB)

    def forward(self, ids):
        h = self.emb(ids)
        for b in self.blocks:
            h = b(h)
        return self.head(self.ln_f(h))


def wchar():
    with open("/proc/self/io") as f:
        for line in f:
            if line.startswith("wchar:"):
                return int(line.split()[1])


EVENTS = []
RECORD = False
GROUPS = []  # FSDPParamGroup objects, each with a _trace_name
CTX = {"prefetch_by": None}
T0 = [0]


def _nbytes(t):
    return t.numel() * t.element_size()


def mem():
    """Parameter-related memory this rank holds, in bytes, by owner.

    Buffers are counted while FSDP holds a reference to them (a group's
    pending all-gather result, the all-gather state kept for copy-in overlap,
    the retained reduce-scatter inputs). Counting Python object lifetimes
    instead gives the same totals but late by a variable delay, because
    gloo's worker thread releases its reference to a collective's tensors
    asynchronously.
    """
    sharded = unsharded = grads = partial = 0
    gathered = []
    ag = {}
    for g in GROUPS:
        u = 0
        for p in g.fsdp_params:
            sharded += p._sharded_param_data.untyped_storage().nbytes()
            for t in p.all_gather_outputs:
                u += t.untyped_storage().nbytes()
            small = getattr(p, "_sharded_post_forward_param_data", None)
            if small is not None:
                partial += small.untyped_storage().nbytes()
            gr = p.sharded_param.grad
            if gr is not None:
                grads += _nbytes(gr._local_tensor)
        unsharded += u
        if u:
            gathered.append(g._trace_name)
        if g._all_gather_result is not None:
            o = g._all_gather_result.all_gather_output
            ag[id(o)] = _nbytes(o)
    if CTX.get("ag_inflight") is not None:
        o = CTX["ag_inflight"]
        ag[id(o)] = _nbytes(o)
    comm = GROUPS[0].comm_ctx
    if comm.all_gather_state is not None:
        o = comm.all_gather_state.all_gather_result.all_gather_output
        ag[id(o)] = _nbytes(o)
    rs = {id(s.reduce_scatter_input): _nbytes(s.reduce_scatter_input) for s in comm.reduce_scatter_states}
    for t in CTX.get("rs_inflight") or ():
        rs[id(t)] = _nbytes(t)
    rs_in = sum(rs.values())
    return {
        "sharded": sharded,
        "unsharded": unsharded,
        **({"partial": partial} if CTX.get("reshard_int") else {}),
        "ag_buf": sum(ag.values()),
        "rs_in": rs_in,
        "grad": grads,
        "gathered": gathered,
    }


def emit(kind, unit, **kw):
    if not RECORD:
        return
    e = {"i": len(EVENTS), "t_us": round((time.perf_counter() - T0[0]) * 1e6), "kind": kind, "unit": unit}
    e.update(kw)
    e["mem"] = mem()
    EVENTS.append(e)


def group_ranks(group):
    return dist.get_process_group_ranks(group)


class TracedAllGather(DefaultAllGather):
    def __init__(self, name):
        self.name = name

    def __call__(self, output_tensor, input_tensor, group, async_op=False):
        by = CTX["prefetch_by"]
        CTX["ag_inflight"] = output_tensor
        w0 = wchar()
        emit("ag_start", self.name, numel=output_tensor.numel(), dtype=str(output_tensor.dtype),
             ranks=group_ranks(group), prefetch_by=by)
        work = super().__call__(output_tensor, input_tensor, group, async_op)
        emit("ag_end", self.name, sent=wchar() - w0 if not async_op else None,
             out_bytes=output_tensor.numel() * output_tensor.element_size())
        return work


class TracedReduceScatter(DefaultReduceScatter):
    def __init__(self, name):
        self.name = name

    def __call__(self, output_tensor, input_tensor, group, op, async_op=False):
        CTX["rs_inflight"] = (input_tensor, output_tensor)
        w0 = wchar()
        emit("rs_start", self.name, numel=input_tensor.numel(), dtype=str(input_tensor.dtype),
             ranks=group_ranks(group))
        work = super().__call__(output_tensor, input_tensor, group, op, async_op)
        emit("rs_end", self.name, sent=wchar() - w0,
             in_bytes=input_tensor.numel() * input_tensor.element_size())
        return work


_orig_all_reduce = dist.all_reduce


def traced_all_reduce(tensor, op=dist.ReduceOp.SUM, group=None, async_op=False):
    if not RECORD:
        return _orig_all_reduce(tensor, op=op, group=group, async_op=async_op)
    w0 = wchar()
    emit("ar_start", CTX.get("rs_unit"), numel=tensor.numel(), dtype=str(tensor.dtype),
         ranks=group_ranks(group) if group is not None else list(range(dist.get_world_size())))
    work = _orig_all_reduce(tensor, op=op, group=group, async_op=async_op)
    emit("ar_end", CTX.get("rs_unit"), sent=wchar() - w0,
         in_bytes=tensor.numel() * tensor.element_size())
    return work


def install_patches():
    dist.all_reduce = traced_all_reduce

    import torch.distributed.fsdp._fully_shard._fsdp_param_group as pg_mod

    orig_copy_out = pg_mod.foreach_all_gather_copy_out

    def foreach_all_gather_copy_out(result, fsdp_params, group, **kw):
        r = orig_copy_out(result, fsdp_params, group, **kw)
        # flat buffer and per-parameter copies are both alive here
        emit("copied", fsdp_params[0]._trace_unit)
        return r

    pg_mod.foreach_all_gather_copy_out = foreach_all_gather_copy_out

    orig_unshard = FSDPParamGroup.unshard

    def unshard(self, *a, **k):
        try:
            return orig_unshard(self, *a, **k)
        finally:
            CTX["ag_inflight"] = None  # now owned by self._all_gather_result

    FSDPParamGroup.unshard = unshard

    orig_wait = FSDPParamGroup.wait_for_unshard

    def wait_for_unshard(self):
        was = self.is_unsharded
        r = orig_wait(self)
        if not was and self.is_unsharded:
            emit("copy_out", self._trace_name, state=self._training_state.name)
        return r

    FSDPParamGroup.wait_for_unshard = wait_for_unshard

    orig_reshard = FSDPParamGroup.reshard

    def reshard(self):
        was = self.is_unsharded
        r = orig_reshard(self)
        if was and not self.is_unsharded:
            emit("reshard", self._trace_name, state=self._training_state.name)
        return r

    FSDPParamGroup.reshard = reshard

    orig_post_backward = FSDPParamGroup.post_backward

    def post_backward(self, *a):
        CTX["rs_unit"] = self._trace_name
        emit("post_backward", self._trace_name)
        try:
            return orig_post_backward(self, *a)
        finally:
            CTX["rs_inflight"] = None

    FSDPParamGroup.post_backward = post_backward

    orig_prefetch = FSDPParamGroup.__dict__["_prefetch_unshard"].__func__

    def _prefetch_unshard(target, pass_type):
        CTX["prefetch_by"] = pass_type
        try:
            return orig_prefetch(target, pass_type)
        finally:
            CTX["prefetch_by"] = None

    FSDPParamGroup._prefetch_unshard = staticmethod(_prefetch_unshard)


def add_compute_hooks(name, module, input_grad=True, grad_hook_module=None):
    """fwd_start/fwd_end around the module's own forward (inside FSDP's
    pre-forward unshard and post-forward reshard); bwd_start when the gradient
    of its output arrives, registered after FSDP's pre-backward hook on the
    same tensor so that it fires after FSDP's backward unshard; bwd_end when
    the gradient of its input has been computed."""

    def pre(mod, args):
        emit("fwd_start", name)

    def post(mod, args, out):
        emit("fwd_end", name)
        if input_grad and args and torch.is_tensor(args[0]) and args[0].requires_grad:
            args[0].register_hook(lambda g: emit("bwd_end", name))

    def post_last(mod, args, out):
        if torch.is_tensor(out) and out.requires_grad:
            out.register_hook(lambda g: emit("bwd_start", name))

    module.register_forward_pre_hook(pre)
    module.register_forward_hook(post, prepend=True)
    (grad_hook_module or module).register_forward_hook(post_last)


def batch_for(rank, step, world):
    g = torch.Generator().manual_seed(1000 * step + rank)
    return torch.randint(0, VOCAB, (BATCH, SEQ), generator=g)


def loss_fn(model, ids):
    logits = model(ids[:, :-1])
    return nn.functional.cross_entropy(logits.reshape(-1, VOCAB), ids[:, 1:].reshape(-1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reshard", default="true", choices=["true", "false", "2"])
    ap.add_argument("--prefetch", default="default", choices=["off", "default", "explicit", "explicit2"])
    ap.add_argument("--mesh", default="fsdp", choices=["fsdp", "hsdp"])
    ap.add_argument("--mp", default="fp32", choices=["fp32", "bf16", "bf16r"])
    ap.add_argument("--units", default="root", choices=["root", "split"])
    ap.add_argument("--vocab", type=int, default=VOCAB)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    globals()["VOCAB"] = args.vocab
    torch.set_num_threads(1)
    dist.init_process_group("gloo")
    rank, world = dist.get_rank(), dist.get_world_size()

    torch.manual_seed(0)
    model = Net()
    ref = Net()
    ref.load_state_dict(model.state_dict())

    if args.mesh == "hsdp":
        mesh = init_device_mesh("cpu", (2, 2), mesh_dim_names=("replicate", "shard"))
    else:
        mesh = init_device_mesh("cpu", (world,), mesh_dim_names=("shard",))
    mp = {
        "fp32": MixedPrecisionPolicy(),
        "bf16": MixedPrecisionPolicy(param_dtype=torch.bfloat16),
        "bf16r": MixedPrecisionPolicy(param_dtype=torch.bfloat16, reduce_dtype=torch.bfloat16),
    }[args.mp]
    rafs = {"true": True, "false": False, "2": 2}[args.reshard]
    CTX["reshard_int"] = args.reshard == "2"
    units = [("root", model)] + [(f"blocks.{i}", b) for i, b in enumerate(model.blocks)]
    if args.units == "split":
        shard(model, mesh)
        units += [("emb", model.emb), ("head", model.head)]
    else:
        for b in model.blocks:
            fully_shard(b, mesh=mesh, reshard_after_forward=rafs, mp_policy=mp)
        fully_shard(model, mesh=mesh, mp_policy=mp)  # root: reshard_after_forward defaults to False

    for name, m in units:
        for g in m._get_fsdp_state()._fsdp_param_groups:
            g._trace_name = name
            for p in g.fsdp_params:
                p._trace_unit = name
            GROUPS.append(g)
        m.set_custom_all_gather(TracedAllGather(name))
        m.set_custom_reduce_scatter(TracedReduceScatter(name))
    blocks = list(model.blocks)
    if args.prefetch == "off":
        for b in blocks:
            b.set_modules_to_backward_prefetch([b])
        model.set_modules_to_backward_prefetch([model])
    elif args.prefetch.startswith("explicit"):
        ahead = 2 if args.prefetch == "explicit2" else 1
        for i, b in enumerate(blocks):
            if i + 1 < L:
                b.set_modules_to_forward_prefetch(blocks[i + 1 : i + 1 + ahead])
            if i > 0:
                b.set_modules_to_backward_prefetch(blocks[max(0, i - ahead) : i][::-1])
        model.set_modules_to_forward_prefetch(blocks[:ahead])
        model.set_modules_to_backward_prefetch(blocks[::-1][:ahead])

    install_patches()
    add_compute_hooks("emb", model.emb, input_grad=False)
    for i, b in enumerate(blocks):
        add_compute_hooks(f"blocks.{i}", b)
    # the head's output is the model's output, on which the root's FSDP
    # pre-backward hook is registered when the root's forward returns
    add_compute_hooks("head", model.head, grad_hook_module=model)

    opt = torch.optim.SGD(model.parameters(), lr=0.1)
    ref_opt = torch.optim.SGD(ref.parameters(), lr=0.1)
    global RECORD
    losses = []
    for step in range(2):
        ids = batch_for(rank, step, world)
        RECORD = step == 1
        T0[0] = time.perf_counter()
        emit("step_start", None)
        loss = loss_fn(model, ids)
        emit("loss", None)
        loss.backward()
        emit("backward_done", None)
        RECORD = False
        opt.step()
        opt.zero_grad()
        losses.append(loss.item())
        # reference: one process, all ranks' batches concatenated
        all_ids = torch.cat([batch_for(r, step, world) for r in range(world)])
        ref_loss = loss_fn(ref, all_ids)
        ref_loss.backward()
        ref_opt.step()
        ref_opt.zero_grad()

    max_diff = 0.0
    with torch.no_grad():
        for (n, p), (_, q) in zip(model.named_parameters(), ref.named_parameters()):
            full = p.full_tensor().float()
            max_diff = max(max_diff, (full - q).abs().max().item())

    unit_info = {}
    for g in GROUPS:
        unit_info[g._trace_name] = {
            "params": [
                {
                    "shape": list(p._orig_size),
                    "numel": p._orig_size.numel(),
                    "padded_sharded_numel": p.padded_sharded_param_size.numel(),
                }
                for p in g.fsdp_params
            ]
        }
    rec = {
        "rank": rank,
        "world": world,
        "config": vars(args),
        "events": EVENTS,
        "units": unit_info,
        "losses": losses,
        "max_param_diff_vs_reference": max_diff,
    }
    out = [None] * world
    dist.all_gather_object(out, rec)
    if rank == 0:
        meta = {"torch": torch.__version__, "model": {"vocab": VOCAB, "d": D, "hidden": H, "blocks": L,
                                                       "seq": SEQ, "batch_per_rank": BATCH}}
        pathlib.Path(args.out).write_text(json.dumps({"meta": meta, "ranks": out}))
        print(args, "events", len(EVENTS), "max diff", max_diff, "losses", losses)
    dist.destroy_process_group()


if __name__ == "__main__":
    main()
