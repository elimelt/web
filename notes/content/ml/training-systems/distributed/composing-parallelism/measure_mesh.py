"""Measures what a 2-D device mesh does on 4 gloo CPU processes, for comparison
with planner.py.

  tp2_fsdp2: mesh ("dp", "tp") = (2, 2); Megatron-style TP + SP inside each
             block through DTensor (parallelize_module), FSDP2 (fully_shard)
             over the "dp" sub-mesh, loss_parallel on the vocab-sharded head.
  pp2_dp2:   mesh ("pp", "dp") = (2, 2); two pipeline stages driven by
             torch.distributed.pipelining.Schedule1F1B, FSDP2 over "dp" with
             reshard_after_forward=False (torchtitan's default under PP).

Per rank it records: storage bytes of parameters, gradients and optimizer
state (local shards), activation bytes saved for backward, every collective
issued (op, mesh axis, logical bytes) through a TorchDispatchMode, bytes
written to sockets (/proc/self/io wchar), and losses checked against a
single-process reference run of the same model on the same global batch.

Run: OMP_NUM_THREADS=1 python -m torch.distributed.run --nproc_per_node 4 \
       measure_mesh.py --config tp2_fsdp2 --out runs/tp2_fsdp2.json
"""
import argparse
import json
import os
import sys
import time
import weakref

import torch
import torch.distributed as dist
import torch.nn.functional as F
from torch.utils._python_dispatch import TorchDispatchMode

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tiny_llama import CFG, TinyLlama, count_params  # noqa: E402

V = CFG["vocab"]

# ---------------------------------------------------------------- counting


class CommCounter(TorchDispatchMode):
    """Records every c10d / functional collective with its group and size."""

    def __init__(self, axis_of_group):
        super().__init__()
        self.axis_of_group = axis_of_group  # group_name -> axis label
        self.records = []
        self.on = True

    def _group(self, args):
        for a in args:
            if isinstance(a, torch.ScriptObject):
                try:
                    pg = dist.ProcessGroup.unbox(a)
                    return pg.group_name, pg.size()
                except Exception:
                    continue
            if isinstance(a, str) and a in self.axis_of_group:
                return a, None
        return None, None

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        name = str(func)
        if self.on and ("c10d" in name) and "wait" not in name and "_wrap_tensor" not in name:
            gname, gsize = self._group(args)
            nbytes, kind = 0, name
            t0 = args[0]
            if "all_gather_into_tensor" in name:  # functional: input, group_size, group_name
                kind, nbytes, gsize = "all_gather", t0.numel() * t0.element_size() * args[1], args[1]
            elif "reduce_scatter_tensor" in name:  # functional: input, op, group_size, group_name
                kind, nbytes, gsize = "reduce_scatter", t0.numel() * t0.element_size(), args[2]
            elif "_c10d_functional.all_reduce" in name:
                kind, nbytes = "all_reduce", t0.numel() * t0.element_size()
            elif "_allgather_base_" in name:  # out, in, pg
                kind, nbytes = "all_gather", t0.numel() * t0.element_size()
            elif "_reduce_scatter_base_" in name:  # out, in, pg
                kind, nbytes = "reduce_scatter", args[1].numel() * args[1].element_size()
            elif "allreduce_" in name:
                kind, nbytes = "all_reduce", sum(t.numel() * t.element_size() for t in t0)
            elif "c10d.send" in name:
                kind, nbytes = "send", sum(t.numel() * t.element_size() for t in t0)
            elif "c10d.recv" in name:
                kind, nbytes = "recv", sum(t.numel() * t.element_size() for t in t0)
            else:
                kind = name
                nbytes = getattr(t0, "numel", lambda: 0)() * getattr(t0, "element_size", lambda: 0)()
            if gsize is None and gname is not None:
                gsize = self.size_of_group.get(gname)
            self.records.append(dict(op=kind, axis=self.axis_of_group.get(gname, gname), bytes=int(nbytes), n=gsize))
        return func(*args, **(kwargs or {}))


def ring_sent(rec):
    """Bytes one rank sends under the ring algorithm (the planner's model)."""
    n, b = rec["n"] or 1, rec["bytes"]
    if rec["op"] == "all_reduce":
        return 2 * (n - 1) / n * b
    if rec["op"] in ("all_gather", "reduce_scatter"):
        return (n - 1) / n * b
    if rec["op"] == "send":
        return b
    return 0.0


def summarize_comm(records):
    out = {}
    for r in records:
        k = f'{r["axis"]}:{r["op"]}'
        e = out.setdefault(k, dict(count=0, logical_bytes=0, ring_sent_bytes=0.0))
        e["count"] += 1
        e["logical_bytes"] += r["bytes"]
        e["ring_sent_bytes"] += ring_sent(r)
    return out


def wchar():
    with open("/proc/self/io") as f:
        for line in f:
            if line.startswith("wchar"):
                return int(line.split()[1])
    return 0


def local_bytes(t):
    """Bytes of the local shard (numel x element size). FSDP2's sharded
    gradients are views into a larger reduce-scatter buffer, so storage size
    would count that buffer once per parameter."""
    if t is None:
        return 0
    if hasattr(t, "to_local"):
        t = t.to_local()
    return t.numel() * t.element_size()


class SavedTracker:
    """saved_tensors_hooks that count activation bytes (params excluded),
    deduplicated by storage, and track the live total and its peak."""

    def __init__(self):
        self.live = {}  # storage ptr -> [bytes, refcount]
        self.total_live = 0
        self.peak = 0
        self.packed_unique = {}  # storage ptr -> bytes, since last reset
        self.skipped = 0
        self.debug = None

    def pack(self, t):
        if t.is_leaf and t.requires_grad:  # a parameter (sharded or unsharded)
            return t
        if hasattr(t, "to_local"):
            local = t.to_local()
        else:
            local = t
        try:
            st = local.untyped_storage()
            ptr, nb = st.data_ptr(), st.nbytes()
        except RuntimeError:
            # FSDP2's unsharded-parameter views: storage swapped out, not an activation
            self.skipped += 1
            return t
        self.packed_unique[ptr] = nb
        if self.debug is not None:
            self.debug.append((tuple(local.shape), str(local.dtype), nb, ptr))
        if ptr in self.live:
            self.live[ptr][1] += 1
        else:
            self.live[ptr] = [nb, 1]
            self.total_live += nb
            self.peak = max(self.peak, self.total_live)
        box = _Box(t)
        weakref.finalize(box, self._release, ptr)
        return box

    def _release(self, ptr):
        e = self.live.get(ptr)
        if e is None:
            return
        e[1] -= 1
        if e[1] == 0:
            self.total_live -= e[0]
            del self.live[ptr]

    @staticmethod
    def unpack(x):
        return x.t if isinstance(x, _Box) else x

    def hooks(self):
        return torch.autograd.graph.saved_tensors_hooks(self.pack, self.unpack)


class _Box:
    __slots__ = ("t", "__weakref__")

    def __init__(self, t):
        self.t = t


# ---------------------------------------------------------------- data


def global_batch(n_seq, seq, seed):
    g = torch.Generator().manual_seed(seed)
    x = torch.randint(0, V, (n_seq, seq + 1), generator=g)
    return x[:, :-1].contiguous(), x[:, 1:].contiguous()


def reference_losses(n_seq, seq, steps, micro, lr):
    """Single-process run on the whole global batch, gradient accumulation over
    `micro` equal chunks, Adam; returns the loss of each step."""
    torch.manual_seed(0)
    m = TinyLlama()
    opt = torch.optim.Adam(m.parameters(), lr=lr)
    losses = []
    for step in range(steps):
        x, y = global_batch(n_seq, seq, 100 + step)
        tot = 0.0
        for xc, yc in zip(x.chunk(micro), y.chunk(micro)):
            loss = F.cross_entropy(m(xc).reshape(-1, V), yc.reshape(-1)) / micro
            loss.backward()
            tot += loss.item()
        opt.step()
        opt.zero_grad()
        losses.append(tot)
    return losses


# ---------------------------------------------------------------- configs


def tp_plan_block():
    from torch.distributed.tensor import Replicate, Shard
    from torch.distributed.tensor.parallel import ColwiseParallel, PrepareModuleInput, RowwiseParallel, SequenceParallel

    return {
        "attention_norm": SequenceParallel(),
        "attention": PrepareModuleInput(input_layouts=(Shard(1),), desired_input_layouts=(Replicate(),)),
        "attention.wq": ColwiseParallel(),
        "attention.wk": ColwiseParallel(),
        "attention.wv": ColwiseParallel(),
        "attention.wo": RowwiseParallel(output_layouts=Shard(1)),
        "ffn_norm": SequenceParallel(),
        "feed_forward": PrepareModuleInput(input_layouts=(Shard(1),), desired_input_layouts=(Replicate(),)),
        "feed_forward.w1": ColwiseParallel(),
        "feed_forward.w3": ColwiseParallel(),
        "feed_forward.w2": RowwiseParallel(output_layouts=Shard(1)),
    }


def run_tp2_fsdp2(args):
    from torch.distributed.device_mesh import init_device_mesh
    from torch.distributed.fsdp import fully_shard
    from torch.distributed.tensor import Replicate, Shard
    from torch.distributed.tensor.parallel import ColwiseParallel, RowwiseParallel, SequenceParallel, loss_parallel, parallelize_module

    rank = dist.get_rank()
    mesh = init_device_mesh("cpu", (2, 2), mesh_dim_names=("dp", "tp"))
    groups = {"dp": mesh["dp"].mesh.tolist(), "tp": mesh["tp"].mesh.tolist()}
    axis_of_group = {mesh["dp"].get_group().group_name: "dp", mesh["tp"].get_group().group_name: "tp"}
    size_of_group = {k: 2 for k in axis_of_group}
    dp_rank = mesh["dp"].get_local_rank()

    torch.manual_seed(0)
    model = TinyLlama()
    parallelize_module(
        model,
        mesh["tp"],
        {
            "tok_embeddings": RowwiseParallel(input_layouts=Replicate(), output_layouts=Shard(1)),
            "norm": SequenceParallel(),
            "output": ColwiseParallel(input_layouts=Shard(1), output_layouts=Shard(-1), use_local_output=False),
        },
    )
    for blk in model.layers.values():
        parallelize_module(blk, mesh["tp"], tp_plan_block())
        fully_shard(blk, mesh=mesh["dp"], reshard_after_forward=True)
    fully_shard(model, mesh=mesh["dp"], reshard_after_forward=True)
    opt = torch.optim.Adam(model.parameters(), lr=args.lr)

    counter = CommCounter(axis_of_group)
    counter.size_of_group = size_of_group
    micro, n_seq, seq = args.micro, args.n_seq, args.seq
    per_dp = n_seq // 2
    losses, steps = [], []
    for step in range(args.steps):
        x, y = global_batch(n_seq, seq, 100 + step)
        x = x[dp_rank * per_dp:(dp_rank + 1) * per_dp]
        y = y[dp_rank * per_dp:(dp_rank + 1) * per_dp]
        dist.barrier()
        counter.records = []
        w0, t0 = wchar(), time.perf_counter()
        tot = torch.zeros(())
        with counter:
            for xc, yc in zip(x.chunk(micro), y.chunk(micro)):
                out = model(xc)
                with loss_parallel():
                    loss = F.cross_entropy(out.reshape(-1, V), yc.reshape(-1)) / micro
                    loss.backward()
                tot += loss.detach().full_tensor() if hasattr(loss, "full_tensor") else loss.detach()
        grad_bytes = sum(local_bytes(p.grad) for p in model.parameters())
        with counter:
            opt.step()
        opt.zero_grad()
        w1, t1 = wchar(), time.perf_counter()
        # mean over the dp replicas = the global-batch loss
        dist.all_reduce(tot)
        losses.append(tot.item() / 4)  # summed over 2 dp x 2 tp ranks, each holding the same dp value
        steps.append(dict(comm=summarize_comm(counter.records), wchar=w1 - w0, seconds=t1 - t0, grad_bytes=grad_bytes))

    param_bytes = sum(local_bytes(p) for p in model.parameters())
    opt_bytes = sum(local_bytes(v) for st in opt.state.values() for k, v in st.items() if torch.is_tensor(v) and v.dim() > 0)

    # activation bytes per layer: forward one microbatch at two sequence lengths
    act = {}
    tracker = SavedTracker()
    for s in (args.seq, 2 * args.seq):
        xa, ya = global_batch(args.act_mb, s, 7)
        tracker.packed_unique = {}
        layer_bytes = []
        handles = []
        cur = {}

        def pre(mod, inp):
            tracker.packed_unique = {}
            if os.environ.get("SAVED_DEBUG") and dist.get_rank() == 0 and not layer_bytes:
                tracker.debug = []

        def post(mod, inp, out):
            layer_bytes.append(sum(tracker.packed_unique.values()))
            if tracker.debug is not None:
                print("SAVED", s, tracker.debug)
                tracker.debug = None

        for blk in model.layers.values():
            handles.append(blk.register_forward_pre_hook(pre))
            handles.append(blk.register_forward_hook(post))
        with tracker.hooks():
            out = model(xa)
            with loss_parallel():
                loss = F.cross_entropy(out.reshape(-1, V), ya.reshape(-1))
        for h in handles:
            h.remove()
        with loss_parallel():
            loss.backward()
        model.zero_grad()
        act[s] = layer_bytes
    return dict(groups=groups, losses=losses, steps=steps, param_bytes=param_bytes, opt_bytes=opt_bytes,
                act_layer_bytes={str(k): v for k, v in act.items()}, act_mb=args.act_mb)


def run_pp2_dp2(args):
    from torch.distributed.device_mesh import init_device_mesh
    from torch.distributed.fsdp import fully_shard
    from torch.distributed.pipelining import PipelineStage, Schedule1F1B

    rank = dist.get_rank()
    mesh = init_device_mesh("cpu", (2, 2), mesh_dim_names=("pp", "dp"))
    groups = {"pp": mesh["pp"].mesh.tolist(), "dp": mesh["dp"].mesh.tolist()}
    axis_of_group = {mesh["dp"].get_group().group_name: "dp", mesh["pp"].get_group().group_name: "pp"}
    pp_rank, dp_rank = mesh["pp"].get_local_rank(), mesh["dp"].get_local_rank()

    torch.manual_seed(0)
    full = TinyLlama()
    layers = [0, 1] if pp_rank == 0 else [2, 3]
    stage_mod = TinyLlama(layers=layers, first=pp_rank == 0, last=pp_rank == 1)
    sd = {k: v for k, v in full.state_dict().items() if k in stage_mod.state_dict()}
    stage_mod.load_state_dict(sd)
    del full
    for blk in stage_mod.layers.values():
        fully_shard(blk, mesh=mesh["dp"], reshard_after_forward=False)
    fully_shard(stage_mod, mesh=mesh["dp"], reshard_after_forward=False)
    stage = PipelineStage(stage_mod, pp_rank, 2, torch.device("cpu"), group=mesh["pp"].get_group())
    micro, n_seq, seq = args.micro, args.n_seq, args.seq
    per_dp = n_seq // 2

    def loss_fn(out, tgt):
        return F.cross_entropy(out.reshape(-1, V), tgt.reshape(-1))

    sched = Schedule1F1B(stage, n_microbatches=micro, loss_fn=loss_fn)
    opt = torch.optim.Adam(stage_mod.parameters(), lr=args.lr)
    counter = CommCounter(axis_of_group)
    counter.size_of_group = {k: 2 for k in axis_of_group}
    tracker = SavedTracker()
    unsharded_peak = [0]

    def sample_unsharded(*_):
        # bytes of parameters currently unsharded (FSDP2 swaps module params
        # to unsharded tensors between all-gather and reshard)
        tot = 0
        for p in stage_mod.parameters():
            tot += local_bytes(p)
        unsharded_peak[0] = max(unsharded_peak[0], tot)

    hs = []
    for blk in stage_mod.layers.values():
        hs.append(blk.register_forward_hook(sample_unsharded))
        hs.append(blk.register_full_backward_hook(lambda *a: sample_unsharded()))

    losses, steps = [], []
    live_trace = []
    for step in range(args.steps):
        x, y = global_batch(n_seq, seq, 100 + step)
        x = x[dp_rank * per_dp:(dp_rank + 1) * per_dp]
        y = y[dp_rank * per_dp:(dp_rank + 1) * per_dp]
        dist.barrier()
        counter.records = []
        tracker.peak = 0
        w0, t0 = wchar(), time.perf_counter()
        mb_losses = []
        with counter, tracker.hooks():
            if pp_rank == 0:
                sched.step(x)
            else:
                sched.step(target=y, losses=mb_losses)
        grad_bytes = sum(local_bytes(p.grad) for p in stage_mod.parameters())
        with counter:
            opt.step()
        opt.zero_grad()
        w1, t1 = wchar(), time.perf_counter()
        tot = torch.tensor(sum(l.item() for l in mb_losses) / micro if mb_losses else 0.0)
        dist.all_reduce(tot)
        losses.append(tot.item() / 2)  # two last-stage ranks contribute
        steps.append(dict(comm=summarize_comm(counter.records), wchar=w1 - w0, seconds=t1 - t0, grad_bytes=grad_bytes,
                          act_peak=tracker.peak))
    for h in hs:
        h.remove()
    param_bytes = sum(local_bytes(p) for p in stage_mod.parameters())
    opt_bytes = sum(local_bytes(v) for st in opt.state.values() for k, v in st.items() if torch.is_tensor(v) and v.dim() > 0)

    # one microbatch's saved activations on this stage, for the in-flight ratio
    xa, ya = global_batch(per_dp // micro, seq, 7)
    t1m = SavedTracker()
    stage_mod2 = TinyLlama(layers=layers, first=pp_rank == 0, last=pp_rank == 1)
    inp = xa if pp_rank == 0 else torch.randn(xa.shape[0], seq, CFG["dim"], requires_grad=True)
    with t1m.hooks():
        out = stage_mod2(inp)
    one_mb = t1m.peak
    return dict(groups=groups, losses=losses, steps=steps, param_bytes=param_bytes, opt_bytes=opt_bytes,
                unsharded_param_peak=unsharded_peak[0], one_microbatch_act=one_mb, pp_rank=pp_rank)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", required=True, choices=["tp2_fsdp2", "pp2_dp2"])
    ap.add_argument("--out", required=True)
    ap.add_argument("--steps", type=int, default=3)
    ap.add_argument("--micro", type=int, default=2)
    ap.add_argument("--n_seq", type=int, default=8)
    ap.add_argument("--seq", type=int, default=64)
    ap.add_argument("--act_mb", type=int, default=2)
    ap.add_argument("--lr", type=float, default=1e-3)
    args = ap.parse_args()
    dist.init_process_group("gloo")
    rank = dist.get_rank()
    res = run_tp2_fsdp2(args) if args.config == "tp2_fsdp2" else run_pp2_dp2(args)
    res.update(rank=rank, config=args.config, args=vars(args), torch=torch.__version__, python=sys.version.split()[0])
    gathered = [None] * dist.get_world_size()
    dist.all_gather_object(gathered, res)
    if rank == 0:
        ref = reference_losses(args.n_seq, args.seq, args.steps, args.micro if args.config == "tp2_fsdp2" else args.micro, args.lr)
        out = dict(config=args.config, ranks=gathered, reference_losses=ref, params=count_params())
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w") as f:
            json.dump(out, f, indent=1)
        print(json.dumps(dict(losses=gathered[0]["losses"], ref=ref)))
    dist.destroy_process_group()


if __name__ == "__main__":
    main()
