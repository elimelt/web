"""Tensor and sequence parallelism with torch.distributed primitives only.

A small decoder (vocab-parallel embedding, one pre-LayerNorm block with GQA
attention, RoPE and a GeLU MLP, final LayerNorm, vocab-parallel LM head and
cross entropy) written the way Megatron-LM's megatron/core/tensor_parallel
writes it: conjugate autograd functions f/g (mappings.py), a column-parallel
linear that all-gathers its sequence-sharded input and saves only the shard
(layers.py, LinearWithGradAccumulationAndAsyncCommunication), a vocab-parallel
embedding that masks out-of-range ids (layers.py, VocabParallelEmbedding) and
a vocab-parallel cross entropy with three AllReduces (cross_entropy.py).

Tensors are laid out [s, b, h] as in Megatron, so sequence parallelism shards
dimension 0. A single-process reference with the full matrices is in
reference_forward(); it shares no code with the sharded path.
"""

import math
import time

import torch
import torch.distributed as dist
import torch.nn.functional as F

# ---------------------------------------------------------------- accounting

LOG = []  # one record per collective call on this rank
PHASE = {"name": "fwd"}
REGION = {"name": "embedding"}  # attributes saved activations to a part of the model


def _wchar():
    with open("/proc/self/io") as fh:
        for line in fh:
            if line.startswith("wchar"):
                return int(line.split()[1])
    return 0


def ring_bytes(op, numel_in, elem, t):
    """Bytes one rank sends in a ring implementation (NCCL's ring algorithm)."""
    if op == "all_reduce":
        return 2 * (t - 1) / t * numel_in * elem
    if op == "all_gather":  # numel_in is the local shard
        return (t - 1) * numel_in * elem
    if op == "reduce_scatter":  # numel_in is the full input
        return (t - 1) / t * numel_in * elem
    raise ValueError(op)


def _record(op, label, x, group, fn):
    t = dist.get_world_size(group)
    before = _wchar()
    out = fn()
    sent = _wchar() - before
    LOG.append(
        dict(
            phase=PHASE["name"],
            op=op,
            label=label,
            shape=list(x.shape),
            numel=x.numel(),
            elem=x.element_size(),
            ring=ring_bytes(op, x.numel(), x.element_size(), t),
            wchar=sent,
        )
    )
    return out


def all_reduce(x, label, group=None, op=dist.ReduceOp.SUM):
    return _record("all_reduce", label, x, group, lambda: (dist.all_reduce(x, op=op, group=group), x)[1])


def all_gather0(x, label, group=None):
    t = dist.get_world_size(group)
    out = torch.empty((x.shape[0] * t,) + tuple(x.shape[1:]), dtype=x.dtype)
    return _record("all_gather", label, x, group, lambda: (dist.all_gather_into_tensor(out, x.contiguous(), group=group), out)[1])


def reduce_scatter0(x, label, group=None):
    t = dist.get_world_size(group)
    out = torch.empty((x.shape[0] // t,) + tuple(x.shape[1:]), dtype=x.dtype)
    return _record("reduce_scatter", label, x, group, lambda: (dist.reduce_scatter_tensor(out, x.contiguous(), group=group), out)[1])


# ------------------------------------------------- Megatron's conjugate maps


class CopyToTP(torch.autograd.Function):
    """f: identity forward, AllReduce backward (_CopyToModelParallelRegion)."""

    @staticmethod
    def forward(ctx, x, label):
        ctx.label = label
        return x.view_as(x)

    @staticmethod
    def backward(ctx, g):
        return all_reduce(g.contiguous().clone(), ctx.label + ".f_bwd"), None


class ReduceFromTP(torch.autograd.Function):
    """g: AllReduce forward, identity backward (_ReduceFromModelParallelRegion)."""

    @staticmethod
    def forward(ctx, x, label):
        return all_reduce(x.contiguous().clone(), label + ".g_fwd")

    @staticmethod
    def backward(ctx, g):
        return g, None


class ReduceScatterToSP(torch.autograd.Function):
    """g-bar: ReduceScatter forward, AllGather backward (_ReduceScatterToSequenceParallelRegion)."""

    @staticmethod
    def forward(ctx, x, label):
        ctx.label = label
        return reduce_scatter0(x, label + ".rs_fwd")

    @staticmethod
    def backward(ctx, g):
        return all_gather0(g.contiguous(), ctx.label + ".ag_bwd"), None


class ColumnLinearSP(torch.autograd.Function):
    """Column-parallel linear on a sequence-sharded input.

    Forward all-gathers the input along the sequence and multiplies. Only the
    local shard is saved; backward all-gathers it again for the weight
    gradient and reduce-scatters the input gradient, as Megatron-LM's
    LinearWithGradAccumulationAndAsyncCommunication does with
    sequence_parallel=True. save_gathered=True instead keeps the gathered
    input, which removes the second all-gather at the cost of t times the
    activation memory for this input.
    """

    @staticmethod
    def forward(ctx, x_shard, w, label, save_gathered):
        total = all_gather0(x_shard, label + ".ag_fwd")
        ctx.label, ctx.save_gathered = label, save_gathered
        ctx.save_for_backward(total if save_gathered else x_shard, w)
        return total @ w.t()

    @staticmethod
    def backward(ctx, g):
        saved, w = ctx.saved_tensors
        total = saved if ctx.save_gathered else all_gather0(saved, ctx.label + ".ag_bwd_wgrad")
        grad_total = g @ w
        grad_shard = reduce_scatter0(grad_total, ctx.label + ".rs_bwd")
        g2 = g.reshape(-1, g.shape[-1])
        grad_w = g2.t() @ total.reshape(-1, total.shape[-1])
        return grad_shard, grad_w, None, None


class VocabParallelCE(torch.autograd.Function):
    """Megatron-LM's _VocabParallelCrossEntropy: max, target logit and sum-exp by AllReduce."""

    @staticmethod
    def forward(ctx, logits, target, v0, v1, label):
        logits = logits.clone()
        m = logits.max(dim=-1)[0]
        all_reduce(m, label + ".max", op=dist.ReduceOp.MAX)
        logits -= m.unsqueeze(-1)
        mask = (target < v0) | (target >= v1)
        local = (target - v0).clamp(0, v1 - v0 - 1)
        pred = logits.gather(-1, local.unsqueeze(-1)).squeeze(-1)
        pred = pred.masked_fill(mask, 0.0)
        all_reduce(pred, label + ".target_logit")
        exp = logits.exp()
        sumexp = exp.sum(-1)
        all_reduce(sumexp, label + ".sum_exp")
        loss = sumexp.log() - pred
        softmax = exp / sumexp.unsqueeze(-1)
        ctx.save_for_backward(softmax, mask, local)
        return loss

    @staticmethod
    def backward(ctx, g):
        softmax, mask, local = ctx.saved_tensors
        grad = softmax.clone()
        upd = (~mask).to(grad.dtype)
        grad.scatter_add_(-1, local.unsqueeze(-1), -upd.unsqueeze(-1))
        return grad * g.unsqueeze(-1), None, None, None, None


# ------------------------------------------------------------------- model


def init_full(cfg, seed=0, dtype=torch.float64):
    """Full (unsharded) parameters, identical on every rank."""
    g = torch.Generator().manual_seed(seed)
    h, V, H, KV, d, ffn = cfg["h"], cfg["V"], cfg["H"], cfg["KV"], cfg["hd"], cfg["ffn"]

    def rnd(*shape, scale):
        return (torch.randn(*shape, generator=g, dtype=torch.float64) * scale).to(dtype)

    p = {
        "emb": rnd(V, h, scale=1.0),
        "ln1_w": 1 + rnd(h, scale=0.1),
        "ln1_b": rnd(h, scale=0.1),
        "wq": rnd(H * d, h, scale=h**-0.5),
        "wk": rnd(KV * d, h, scale=h**-0.5),
        "wv": rnd(KV * d, h, scale=h**-0.5),
        "wo": rnd(h, H * d, scale=(H * d) ** -0.5),
        "ln2_w": 1 + rnd(h, scale=0.1),
        "ln2_b": rnd(h, scale=0.1),
        "w1": rnd(ffn, h, scale=h**-0.5),
        "w2": rnd(h, ffn, scale=ffn**-0.5),
        "lnf_w": 1 + rnd(h, scale=0.1),
        "lnf_b": rnd(h, scale=0.1),
        "wout": rnd(V, h, scale=h**-0.5),
    }
    return p


def rope(x, base=10000.0):
    """x: [b, heads, s, d], rotate pairs (even, odd) by position (global positions)."""
    b, n, s, d = x.shape
    pos = torch.arange(s, dtype=torch.float64)
    inv = base ** (-torch.arange(0, d, 2, dtype=torch.float64) / d)
    ang = (pos[:, None] * inv[None, :]).to(x.dtype)  # [s, d/2]
    cos, sin = ang.cos(), ang.sin()
    x1, x2 = x[..., 0::2], x[..., 1::2]
    out = torch.empty_like(x)
    out[..., 0::2] = x1 * cos - x2 * sin
    out[..., 1::2] = x1 * sin + x2 * cos
    return out


def attention_core(q, k, v, n_q, n_kv, d, drop=None):
    """q: [s,b,n_q*d], k,v: [s,b,n_kv*d] -> [s,b,n_q*d]. Causal, GQA by repeat."""
    s, b, _ = q.shape
    q = q.view(s, b, n_q, d).permute(1, 2, 0, 3)
    k = k.view(s, b, n_kv, d).permute(1, 2, 0, 3)
    v = v.view(s, b, n_kv, d).permute(1, 2, 0, 3)
    q, k = rope(q), rope(k)
    rep = n_q // n_kv
    k = k.repeat_interleave(rep, dim=1)
    v = v.repeat_interleave(rep, dim=1)
    scores = q @ k.transpose(-1, -2) / math.sqrt(d)
    causal = torch.ones(s, s, dtype=torch.bool).triu(1)
    probs = scores.masked_fill(causal, float("-inf")).softmax(-1)
    if drop is not None:
        probs = drop(probs)
    out = probs @ v  # [b, n_q, s, d]
    return out.permute(2, 0, 1, 3).reshape(s, b, n_q * d)


def reference_forward(p, ids, target, cfg):
    """Single process, full matrices, plain autograd."""
    REGION["name"] = "embedding"
    x = F.embedding(ids, p["emb"])  # [s,b,h]
    h = cfg["h"]
    REGION["name"] = "attention"
    a = F.layer_norm(x, (h,), p["ln1_w"], p["ln1_b"])
    q, k, v = a @ p["wq"].t(), a @ p["wk"].t(), a @ p["wv"].t()
    x = x + attention_core(q, k, v, cfg["H"], cfg["KV"], cfg["hd"]) @ p["wo"].t()
    REGION["name"] = "mlp"
    m = F.layer_norm(x, (h,), p["ln2_w"], p["ln2_b"])
    x = x + F.gelu(m @ p["w1"].t()) @ p["w2"].t()
    REGION["name"] = "head"
    y = F.layer_norm(x, (h,), p["lnf_w"], p["lnf_b"])
    logits = y @ p["wout"].t()
    return F.cross_entropy(logits.reshape(-1, cfg["V"]), target.reshape(-1))


class Shards:
    """This rank's slices of the full parameters, as leaf tensors with grads."""

    def __init__(self, full, cfg, rank, t, kv_groups=None):
        H, KV, d, V, ffn = cfg["H"], cfg["KV"], cfg["hd"], cfg["V"], cfg["ffn"]
        self.rank, self.t = rank, t
        self.Hl = H // t
        if KV >= t:
            self.KVl, kv0 = KV // t, rank * (KV // t)
            self.kv_rep = 1
        else:  # KV replication: t/KV ranks share one KV head (vLLM's num_kv_head_replicas)
            self.KVl, self.kv_rep = 1, t // KV
            kv0 = rank // self.kv_rep
        self.kv_range = (kv0, kv0 + self.KVl)
        q0 = rank * self.Hl
        Vl = V // t
        self.v0, self.v1 = rank * Vl, (rank + 1) * Vl
        f0 = rank * ffn // t
        sl = lambda w, a, b: w[a:b].clone()  # noqa: E731
        p = {
            "emb": sl(full["emb"], self.v0, self.v1),
            # Megatron fuses Q, K and V into one column-parallel linear_qkv.
            "wqkv": torch.cat(
                [
                    sl(full["wq"], q0 * d, (q0 + self.Hl) * d),
                    sl(full["wk"], kv0 * d, (kv0 + self.KVl) * d),
                    sl(full["wv"], kv0 * d, (kv0 + self.KVl) * d),
                ]
            ),
            "wo": full["wo"][:, q0 * d : (q0 + self.Hl) * d].clone(),
            "w1": sl(full["w1"], f0, f0 + ffn // t),
            "w2": full["w2"][:, f0 : f0 + ffn // t].clone(),
            "wout": sl(full["wout"], self.v0, self.v1),
        }
        for n in ("ln1_w", "ln1_b", "ln2_w", "ln2_b", "lnf_w", "lnf_b"):
            p[n] = full[n].clone()
        for v in p.values():
            v.requires_grad_(True)
        self.p = p
        self.kv_groups = kv_groups
        self.q0 = q0
        self.f0 = f0
        self.cfg_hd = d

    def reference_slice(self, name, full_grad, cfg):
        """The slice of a full-model gradient that this rank's shard corresponds to."""
        d, ffn = cfg["hd"], cfg["ffn"]
        if name == "emb" or name == "wout":
            return full_grad[self.v0 : self.v1]
        if name == "wqkv":
            gq, gk, gv = full_grad
            a, b = self.kv_range
            return torch.cat([gq[self.q0 * d : (self.q0 + self.Hl) * d], gk[a * d : b * d], gv[a * d : b * d]])
        if name == "wo":
            return full_grad[:, self.q0 * d : (self.q0 + self.Hl) * d]
        if name == "w1":
            return full_grad[self.f0 : self.f0 + ffn // self.t]
        if name == "w2":
            return full_grad[:, self.f0 : self.f0 + ffn // self.t]
        return full_grad


def tp_forward(S, ids, target, cfg, sp, save_gathered=False, drops=None):
    """Sharded forward. Returns the mean loss (identical on every rank).

    drops: optional dict with callables 'attn' (inside the TP region),
    'hidden' (after each row-parallel output) for the RNG experiment.
    """
    p, t, rank = S.p, S.t, S.rank
    h, d = cfg["h"], cfg["hd"]
    s = ids.shape[0]
    drops = drops or {}
    hid = drops.get("hidden", lambda z: z)

    REGION["name"] = "embedding"
    # Vocab-parallel embedding: zero rows this rank does not own, then g or g-bar.
    mask = (ids < S.v0) | (ids >= S.v1)
    local = (ids - S.v0).masked_fill(mask, 0)
    e = F.embedding(local, p["emb"]).masked_fill(mask.unsqueeze(-1), 0.0)
    x = ReduceScatterToSP.apply(e, "embedding") if sp else ReduceFromTP.apply(e, "embedding")
    x = hid(x)

    REGION["name"] = "attention"
    # Attention block. Under SP, x is [s/t, b, h] and LayerNorm runs on the shard.
    a = F.layer_norm(x, (h,), p["ln1_w"], p["ln1_b"])
    wqkv = p["wqkv"]
    if sp:
        qkv = ColumnLinearSP.apply(a, wqkv, "attn.qkv", save_gathered)
    else:
        qkv = CopyToTP.apply(a, "attn.qkv") @ wqkv.t()
    nq, nk = S.Hl * d, S.KVl * d
    q, k, v = qkv.split([nq, nk, nk], dim=-1)
    o = attention_core(q, k, v, S.Hl, S.KVl, d, drops.get("attn")) @ p["wo"].t()
    o = ReduceScatterToSP.apply(o, "attn.out") if sp else ReduceFromTP.apply(o, "attn.out")
    x = x + hid(o)

    # MLP block.
    REGION["name"] = "mlp"
    m = F.layer_norm(x, (h,), p["ln2_w"], p["ln2_b"])
    if sp:
        u = ColumnLinearSP.apply(m, p["w1"], "mlp.fc1", save_gathered)
    else:
        u = CopyToTP.apply(m, "mlp.fc1") @ p["w1"].t()
    z = F.gelu(u) @ p["w2"].t()
    z = ReduceScatterToSP.apply(z, "mlp.fc2") if sp else ReduceFromTP.apply(z, "mlp.fc2")
    x = x + hid(z)

    REGION["name"] = "head"
    # Final LayerNorm, vocab-parallel LM head (no gather of the logits), vocab-parallel CE.
    y = F.layer_norm(x, (h,), p["lnf_w"], p["lnf_b"])
    if sp:
        logits = ColumnLinearSP.apply(y, p["wout"], "lm_head", save_gathered)
    else:
        logits = CopyToTP.apply(y, "lm_head") @ p["wout"].t()
    loss = VocabParallelCE.apply(logits, target, S.v0, S.v1, "xent")
    return loss.mean()


def finalize_grads(S, sp):
    """Gradient reductions that autograd does not do.

    Under SP the LayerNorm parameters see only s/t tokens per rank, so their
    gradients are partial sums and are all-reduced over the TP group
    (Megatron: _allreduce_non_tensor_model_parallel_grads). Replicated KV
    weights are all-reduced over the ranks that share them.
    """
    if sp:
        names = ["ln1_w", "ln1_b", "ln2_w", "ln2_b", "lnf_w", "lnf_b"]
        flat = torch.cat([S.p[n].grad.reshape(-1) for n in names])
        all_reduce(flat, "layernorm_grads")
        off = 0
        for n in names:
            k = S.p[n].numel()
            S.p[n].grad.copy_(flat[off : off + k].view_as(S.p[n]))
            off += k
    if S.kv_rep > 1:
        grp = S.kv_groups[S.rank // S.kv_rep]
        nq = S.Hl * S.cfg_hd
        kv = S.p["wqkv"].grad[nq:]  # the K and V rows, shared with the other replicas
        flat = kv.reshape(-1).clone()
        all_reduce(flat, "kv_replica_grads", group=grp)
        kv.copy_(flat.view_as(kv))


class SavedBytes:
    """Bytes of non-parameter tensors autograd saves for backward, deduplicated by storage."""

    def __init__(self, params):
        self.param_ptrs = {q.untyped_storage().data_ptr() for q in params}
        self.seen = {}
        self.region = {}

    def pack(self, x):
        st = x.untyped_storage()
        ptr = st.data_ptr()
        if ptr not in self.param_ptrs and ptr not in self.seen:
            self.seen[ptr] = st.nbytes()
            r = REGION["name"]
            self.region[r] = self.region.get(r, 0) + st.nbytes()
        return x

    def total(self):
        return sum(self.seen.values())

    def ctx(self):
        return torch.autograd.graph.saved_tensors_hooks(self.pack, lambda x: x)


def now():
    return time.perf_counter()
