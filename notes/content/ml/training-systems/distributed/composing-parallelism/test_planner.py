"""Checks planner.py against references that share none of its formulas.

  messages     a sequence-parallel layer's messages, counted by running it
  pipeline     Megatron-LM's interleaved order, simulated operation by operation
  ports        bytes on every adapter and NVLink port, from eight rings built hop by hop
  hiding       a time line of layers that wait for their weights
  layers       one gather per layer: the delay that the whole-model count left out
  gathered     what attention over gathered keys and values saves, from PyTorch's hooks
  link         a pipeline is on NVLink only if every pair of neighbours shares a machine

Run: python test_planner.py   (needs torch for the first; about 5 seconds)
"""
import itertools
import math

import planner as P


# ------------------------------------------------------------------ messages
def count_messages(layers, embed_and_head, save_gathered):
    """Runs `layers` transformer layers forward and backward through autograd
    functions that only count, one GPU standing in for the group."""
    import torch

    n = dict(ag=0, rs=0)

    class ReduceScatter(torch.autograd.Function):
        @staticmethod
        def forward(ctx, x):
            n["rs"] += 1
            return x.clone()

        @staticmethod
        def backward(ctx, g):
            n["ag"] += 1
            return g

    class Column(torch.autograd.Function):
        """A column-split matrix: gathers its input, as Megatron-LM's
        LinearWithGradAccumulationAndAsyncCommunication does."""

        @staticmethod
        def forward(ctx, x, w):
            n["ag"] += 1
            ctx.save_for_backward(x, w)
            return x @ w

        @staticmethod
        def backward(ctx, g):
            x, w = ctx.saved_tensors
            if not save_gathered:
                n["ag"] += 1  # the saved input was only this GPU's slice
            n["rs"] += 1  # the input gradient is a sum over GPUs
            return g @ w.T, x.T @ g

    ws = [torch.randn(4, 4, requires_grad=True) for _ in range(4 * layers + 2)]
    it = iter(ws)
    x = torch.randn(3, 4) @ next(it)
    if embed_and_head:
        x = ReduceScatter.apply(x)
    for _ in range(layers):
        for _ in range(2):  # attention, then the MLP: column-split, row-split
            x = x + ReduceScatter.apply(torch.tanh(Column.apply(x, next(it))) @ next(it))
    if embed_and_head:
        x = Column.apply(x, next(it))
    x.sum().backward()
    return n["ag"] + n["rs"]


def test_messages():
    for style, gathered in (("megatron", False), ("dtensor", True)):
        for tp in (2, 8):
            c = dict(model="llama3-8b", world=tp * 4, tp=tp, pp=1, global_batch=8, zero=3, tp_style=style)
            got = P.plan(c)["comm"]["tp"]["ops"] / 2  # two microbatches
            assert got == count_messages(32, True, gathered), (style, tp, got)
        # an inner pipeline stage has neither the embedding nor the head
        c = dict(P.PUBLISHED["llama3-405b-8k"], tp_style=style)
        assert P.plan(c)["comm"]["tp"]["ops"] / 32 == count_messages(8, False, gathered)
    print("messages     10 per layer with Megatron-LM's saving, 8 with DTensor's: counted")


# ------------------------------------------------------------------ pipeline
def simulate(p, m, v, tf=1 / 3, tb=2 / 3):
    """Megatron-LM's interleaved schedule. Returns the time of a step, with one
    stage's work on one microbatch as the unit, and each rank's peak of saved
    activations in microbatches."""
    fwd = [(c, j) for g in range(0, m, p) for c in range(v) for j in range(g, min(g + p, m))]
    bwd = [(v - 1 - c, j) for c, j in fwd]
    total = m * v
    todo = []
    for r in range(p):
        if v > 1:
            warm = total if m <= p else min(total, (p - r - 1) * 2 + (v - 1) * p)
        else:
            warm = min(total, p - r - 1)
        ops = [("F", *x) for x in fwd[:warm]]
        for i, x in enumerate(bwd):
            if warm + i < total:
                ops.append(("F", *fwd[warm + i]))
            ops.append(("B", *x))
        todo.append(ops)

    def needs(k, r, c, j):
        if k == "F":
            return ("F", r - 1, c, j) if r else ("F", p - 1, c - 1, j) if c else None
        return ("B", r + 1, c, j) if r < p - 1 else ("B", 0, c + 1, j) if c < v - 1 else ("F", r, c, j)

    end, at, free, live, peak = {}, [0] * p, [0.0] * p, [0] * p, [0] * p
    moved = True
    while moved:
        moved = False
        for r in range(p):
            while at[r] < len(todo[r]):
                k, c, j = todo[r][at[r]]
                d = needs(k, r, c, j)
                if d and d not in end:
                    break
                free[r] = max(free[r], end[d] if d else 0.0) + (tf if k == "F" else tb) / v
                end[(k, r, c, j)] = free[r]
                live[r] += 1 if k == "F" else -1
                peak[r] = max(peak[r], live[r])
                at[r] += 1
                moved = True
    assert all(a == len(t) for a, t in zip(at, todo)), "deadlock"
    return max(free), [x / v for x in peak]


def test_pipeline():
    n = 0
    for p, m, v in itertools.product((2, 4, 8, 16), (1, 2, 4, 8, 16, 32), (1, 2, 4)):
        step, peak = simulate(p, m, v)
        assert math.isclose(step / m - 1, P.pipeline_idle(p, m, v), rel_tol=1e-9, abs_tol=1e-9), (p, m, v)
        r = P.plan(dict(model="llama3-405b", world=8 * p, tp=8, pp=p, global_batch=m, schedule="interleaved", v=v))
        assert [s["inflight"] for s in r["memory_stages"]] == peak, (p, m, v, peak)
        n += 1
    print(f"pipeline     idle time and peak microbatches per stage equal the simulation at {n} settings")


# ------------------------------------------------------------------ ports
def busiest_ports(nodes, per_node, block=1.0):
    """AllGather on one ring per GPU of a node, each entering and leaving
    through a different GPU. Every rank contributes `block` bytes, an equal
    part per ring. Returns the bytes sent by the busiest adapter and by the
    busiest GPU over NVLink."""
    n = nodes * per_node
    net, nvl = {}, {}
    for ch in range(per_node):
        order = [(node, (ch + i) % per_node) for node in range(nodes) for i in range(per_node)]
        for i, src in enumerate(order):
            dst = order[(i + 1) % n]
            sent = (n - 1) * block / per_node
            table = nvl if src[0] == dst[0] else net
            table[src] = table.get(src, 0.0) + sent
    return max(net.values(), default=0.0), max(nvl.values(), default=0.0)


def test_ports():
    g = P.GPUS["h100"]
    for nodes, k in itertools.product((1, 2, 4, 16), (1, 2, 4, 8)):
        if nodes * k == 1:
            continue
        net, nvl = busiest_ports(nodes, k)
        want = max(net / g["ib_bw"], nvl / g["nvl_bw"])
        n, _, bw, _ = P.ring_cost(g, "ag", [(8 // k, nodes * k)])
        got = (n - 1) / bw
        assert math.isclose(got, want), (nodes, k, got, want)
    # NCCL's tuner, by hand: 16 nodes of 8, AllGather and AllReduce
    lat = P.ring_cost(g, "ag", [(1, 128)])[3]
    assert math.isclose(lat, 15 * 14e-6 + 112 * 3.4e-6)
    assert math.isclose(P.ring_cost(g, "ar", [(1, 128)])[3], 2 * lat * 1.4)
    print("ports        a group with k members in a node sends at k x 50 GB/s: eight rings, hop by hop")


# ------------------------------------------------------------------ hiding
def timeline(L, t_layer_fwd, gather, reduce, lat):
    """One adapter, one processor, L equal layers. Weights are gathered in
    order as early as the adapter allows, then dropped; the backward pass
    gathers again and reduces each layer's gradient after it has run."""
    nic = cpu = 0.0
    for _ in range(L):
        nic += gather + lat
        cpu = max(cpu, nic) + t_layer_fwd
    fwd = cpu
    # backward: the adapter alternates between the next gather and the last gradient
    nic = cpu
    for i in range(L):
        nic += gather + lat
        cpu = max(cpu, nic) + 2 * t_layer_fwd
        nic = max(nic, cpu if i == L - 1 else nic) + reduce + lat
    return fwd, max(cpu, nic)


def test_hiding():
    # tokens per GPU above which ZeRO-3 with FP32 gradients hides on one 50 GB/s port
    F = 0.55 * 989e12
    need = 1.5 * F / 50e9
    assert round(need, -2) == 16300
    L, layer = 4000, 1e6  # many thin layers: the limit in which the closed form is exact
    for tok, waits in ((0.8 * need, True), (1.02 * need, False)):
        fwd, step = timeline(L, 2 * layer * tok / F, 2 * layer / 50e9, 4 * layer / 50e9, 0.0)
        busy = L * 6 * layer * tok / F
        assert (step / busy > 1.01) == waits, (tok, step / busy)
    # planner.py, one GPU per node so that each has one port to itself
    one = dict(P.GPUS["h100"], gpus_per_node=1, alpha_ib=0.0)
    for seqs, waits in ((15, True), (18, False)):  # short sequences, so attention adds little
        r = P.plan(dict(model="llama3-8b", gpu=one, world=128, seq=1024, micro_batch=seqs, global_batch=128 * seqs, zero=3))
        assert (r["comm"]["dp"]["exposed"] > 0) == waits, (seqs, r["comm"]["dp"])
        t = r["time"]["compute"]
        fwd, step = timeline(2000, t / 3 / 2000, r["comm"]["dp"]["bytes"] / 4 / 50e9 / 2000, r["comm"]["dp"]["bytes"] / 2 / 50e9 / 2000, 0.0)
        assert math.isclose(step, r["time"]["step"], rel_tol=5e-3), (seqs, step, r["time"]["step"])
    print("hiding       ZeRO-3 needs 16,300 tokens per GPU on one port: closed form and time line agree")


def test_layers():
    base = dict(P.PUBLISHED["llama3-405b-128k"], pp=1, zero=3, v=1, stage_layers=None)
    r = P.plan(base)
    dp = r["comm"]["dp"]
    assert dp["ops"] == 3 * 126
    delay = 3 * 126 * 2047 * 14e-6
    assert math.isclose(dp["time"], dp["bytes"] / 50e9 + delay)
    one_gpu_per_port = r["time"]["compute"] / 126
    fwd, step = timeline(126, one_gpu_per_port / 3, dp["bytes"] / 4 / 50e9 / 126, dp["bytes"] / 2 / 50e9 / 126, delay / 378)
    exposed = step - r["time"]["compute"]
    assert math.isclose(exposed, dp["exposed"], rel_tol=0.03), (exposed, dp["exposed"])
    print(f"layers       405B without a pipeline: {delay:.1f} s of delay per step, {exposed:.1f} s waited on the time line, {dp['exposed']:.1f} in planner.py")


# ------------------------------------------------------------------ gathered
def test_gathered():
    """One GPU's attention in Llama 3 405B at t = 8: 16 query heads, 1 key
    head, its own stretch of the queries and everyone's keys and values."""
    import torch
    import torch.nn.functional as F

    m = P.derived(P.MODELS["llama3-405b"])
    prec, mine = P.PRECISIONS["llama3"], 64
    for cp in (1, 4, 16):
        saved = {}

        def pack(t):
            saved[t.untyped_storage().data_ptr()] = t.untyped_storage().nbytes()
            return t

        q, k, v = (torch.randn(1, heads, n, 128, dtype=torch.bfloat16, requires_grad=True)
                   for heads, n in ((16, mine), (1, cp * mine), (1, cp * mine)))
        with torch.autograd.graph.saved_tensors_hooks(pack, lambda t: t):
            out = F.scaled_dot_product_attention(q, k.expand(-1, 16, -1, -1), v.expand(-1, 16, -1, -1))
        # the attention output is saved by the matrix that follows
        got = sum(saved.values()) + (0 if out.untyped_storage().data_ptr() in saved else out.untyped_storage().nbytes())
        rest = prec["act"] * (2 * m["h"] + 2 * m["ffn"]) / 8  # inputs of the two column-split layers, and the MLP
        want = mine * (P.act_per_token(m, False, 8, prec, "megatron", "selective", cp) - rest)
        assert got == want, (cp, got, want)
    print("gathered     attention with c = 16 saves all 16 shares of K and V: PyTorch's saved tensors")


def test_link():
    for order, (t, c, p) in itertools.product(("pp-dp", "dp-pp"), itertools.product((1, 2, 4, 8), repeat=3)):
        d = 1024 // (t * c * p)
        stride = t * c * (1 if order == "pp-dp" else d)
        one_machine = all(s * stride // 8 == (s + 1) * stride // 8 for s in range(p - 1))
        if p > 1:
            r = P.plan(dict(model="llama3-8b", world=1024, tp=t, cp=c, pp=p, global_batch=1024, order=order))
            assert (r["comm"]["pp"]["link"] == "nvlink") == one_machine, (order, t, c, p)
    print("link         pipelines within one machine use NVLink, all others the network")


if __name__ == "__main__":
    test_gathered()
    test_link()
    test_messages()
    test_pipeline()
    test_ports()
    test_hiding()
    test_layers()
