"""Context-parallel attention on CPU processes: ring attention (forward and
backward), DeepSpeed-Ulysses and the all-gather-KV variant of Llama 3.

Every scheme works on one sequence of S tokens, q heads Hq, kv heads Hkv (GQA
group g = Hq / Hkv) and head dimension D. Tensors are (tokens, heads, D).
A rank's tokens are given by a layout: the list of global positions it holds,
in local order. The mask is causal, optionally restricted to one document
(doc[k] == doc[q]), or absent.

Communication goes through the Comm helper, which records the payload bytes
each rank receives per operation, so the counts can be compared with the
closed forms in cp_measure.py.
"""

from __future__ import annotations

import math
from collections import defaultdict

import torch
import torch.distributed as dist

# ---------------------------------------------------------------------------
# Layouts: which global positions each of N ranks holds.


def layout(kind: str, S: int, N: int, doc_lens: list[int] | None = None) -> list[list[int]]:
    """Positions held by each rank, in local order."""
    if kind == "contiguous":
        c = S // N
        return [list(range(r * c, (r + 1) * c)) for r in range(N)]
    if kind == "zigzag":
        # 2N chunks; rank r holds chunk r and chunk 2N - 1 - r (Llama 3, Megatron,
        # torch's _HeadTailLoadBalancer, ring-flash-attention's zigzag).
        k = S // (2 * N)
        return [list(range(r * k, (r + 1) * k)) + list(range((2 * N - 1 - r) * k, (2 * N - r) * k)) for r in range(N)]
    if kind == "striped":
        # Token i on rank i mod N (Brandon et al. 2023).
        return [list(range(r, S, N)) for r in range(N)]
    if kind == "perdoc-zigzag":
        # Zigzag inside every document (torch's _PerDocumentHeadTailLoadBalancer).
        assert doc_lens is not None and sum(doc_lens) == S
        out: list[list[int]] = [[] for _ in range(N)]
        start = 0
        for L in doc_lens:
            assert L % (2 * N) == 0, "each document length must be a multiple of 2N"
            k = L // (2 * N)
            for r in range(N):
                out[r] += list(range(start + r * k, start + (r + 1) * k))
                out[r] += list(range(start + (2 * N - 1 - r) * k, start + (2 * N - r) * k))
            start += L
        return out
    raise ValueError(kind)


def doc_ids(S: int, doc_lens: list[int] | None) -> torch.Tensor:
    if doc_lens is None:
        return torch.zeros(S, dtype=torch.long)
    return torch.repeat_interleave(torch.arange(len(doc_lens)), torch.tensor(doc_lens))


def mask_for(qpos: torch.Tensor, kpos: torch.Tensor, causal: bool, doc: torch.Tensor) -> torch.Tensor:
    """Boolean (len(qpos), len(kpos)): True where query may attend to key."""
    m = doc[qpos][:, None] == doc[kpos][None, :]
    if causal:
        m &= kpos[None, :] <= qpos[:, None]
    return m


def tiles_touched(m: torch.Tensor, T: int) -> int:
    """T x T tiles (in local order) that hold at least one unmasked entry:
    what a FlashAttention-style kernel that skips empty tiles computes."""
    a, b = m.shape
    pa, pb = (-a) % T, (-b) % T
    mm = torch.nn.functional.pad(m, (0, pb, 0, pa)).reshape((a + pa) // T, T, (b + pb) // T, T)
    return int(mm.any(dim=3).any(dim=1).sum())


# ---------------------------------------------------------------------------
# Reference: single-process attention with autograd.


def reference(q, k, v, causal: bool, doc: torch.Tensor):
    S, Hq, D = q.shape
    g = Hq // k.shape[1]
    pos = torch.arange(S)
    m = mask_for(pos, pos, causal, doc)
    kk = k.repeat_interleave(g, dim=1)
    vv = v.repeat_interleave(g, dim=1)
    s = torch.einsum("qhd,khd->hqk", q, kk) / math.sqrt(D)
    s = s.masked_fill(~m, float("-inf"))
    p = torch.softmax(s, dim=-1)
    return torch.einsum("hqk,khd->qhd", p, vv)


# ---------------------------------------------------------------------------
# Communication with byte accounting.


class Comm:
    def __init__(self):
        self.rank = dist.get_rank()
        self.N = dist.get_world_size()
        self.recv_bytes: dict[str, int] = defaultdict(int)

    def reset(self):
        self.recv_bytes = defaultdict(int)

    def ring_exchange(self, tensor: torch.Tensor, tag: str):
        """Send to rank + 1, receive from rank - 1 (nonblocking). Returns (buffer, wait).

        Each kind of message gets its own point-to-point tag: in the backward
        pass a K/V block and a dK/dV accumulator of the same size are in flight
        between the same two ranks at once.
        """
        out = torch.empty_like(tensor)
        nxt, prv = (self.rank + 1) % self.N, (self.rank - 1) % self.N
        t = {"fwd_kv": 1, "bwd_kv": 2, "bwd_dkv": 3}[tag]
        reqs = [dist.isend(tensor.contiguous(), nxt, tag=t), dist.irecv(out, prv, tag=t)]
        self.recv_bytes[tag] += out.numel() * out.element_size()

        def wait():
            for r in reqs:
                r.wait()
            return out

        return out, wait

    def all_to_all(self, x: torch.Tensor, tag: str) -> torch.Tensor:
        y = torch.empty_like(x)
        dist.all_to_all_single(y, x.contiguous())
        self.recv_bytes[tag] += (self.N - 1) * (y.numel() // self.N) * y.element_size()
        return y

    def all_gather(self, x: torch.Tensor, tag: str) -> torch.Tensor:
        y = torch.empty((self.N * x.shape[0],) + tuple(x.shape[1:]), dtype=x.dtype)
        dist.all_gather_into_tensor(y, x.contiguous())
        self.recv_bytes[tag] += (self.N - 1) * x.numel() * x.element_size()
        return y

    def reduce_scatter(self, x: torch.Tensor, tag: str) -> torch.Tensor:
        y = torch.empty((x.shape[0] // self.N,) + tuple(x.shape[1:]), dtype=x.dtype)
        dist.reduce_scatter_tensor(y, x.contiguous())
        self.recv_bytes[tag] += (self.N - 1) * y.numel() * y.element_size()
        return y


# ---------------------------------------------------------------------------
# Ring attention.


def _block_forward(q, k, v, m, acc, mx, l, scale):
    """One step of the online-softmax recurrence for a (Q block, KV block) pair.

    q (c, Hkv, g, D); k, v (c2, Hkv, D); m (c, c2) bool.
    acc (c, Hkv, g, D) unnormalized output; mx, l (Hkv, g, c) running max and
    normalizer. Updated in place-free style and returned.
    """
    s = torch.einsum("qhgd,khd->hgqk", q, k) * scale
    s = s.masked_fill(~m, float("-inf"))
    bmax = s.amax(dim=-1)
    new = torch.maximum(mx, bmax)
    # Rows with no valid key so far keep max -inf; use 0 there so exp() is 0, not nan.
    safe = torch.where(torch.isinf(new), torch.zeros_like(new), new)
    alpha = torch.exp(mx - safe)  # rescale of the old state: exp(m_old - m_new)
    p = torch.exp(s - safe[..., None])
    l = l * alpha + p.sum(dim=-1)
    acc = acc * alpha.permute(2, 0, 1)[..., None] + torch.einsum("hgqk,khd->qhgd", p, v)
    return acc, new, l


def ring_forward(comm: Comm, q, k, v, qpos, kv_positions, causal, doc, tile=64, record=None):
    """q (c, Hq, D) for positions qpos; k, v (c, Hkv, D) for this rank's positions.

    kv_positions[r] is the position list of rank r (known to all ranks, as the
    layout is). Returns out (c, Hq, D), lse (c, Hq) and per-step work records.
    """
    N, r = comm.N, comm.rank
    c, Hq, D = q.shape
    Hkv = k.shape[1]
    g = Hq // Hkv
    scale = 1.0 / math.sqrt(D)
    qg = q.reshape(c, Hkv, g, D)
    acc = torch.zeros_like(qg)
    mx = torch.full((Hkv, g, c), float("-inf"), dtype=q.dtype)
    l = torch.zeros((Hkv, g, c), dtype=q.dtype)
    kv = torch.cat([k.flatten(), v.flatten()])
    steps = []
    for i in range(N):
        src = (r - i) % N
        if i < N - 1:
            nxt, wait = comm.ring_exchange(kv, "fwd_kv")  # overlap: post before computing
        kk = kv[: k.numel()].reshape(k.shape)
        vv = kv[k.numel():].reshape(v.shape)
        kpos = torch.tensor(kv_positions[src])
        m = mask_for(qpos, kpos, causal, doc)
        entries = int(m.sum())
        steps.append({"step": i, "src": src, "entries": entries, "tiles": tiles_touched(m, tile)})
        if entries:
            acc, mx, l = _block_forward(qg, kk, vv, m, acc, mx, l, scale)
        if i < N - 1:
            kv = wait()
    out = (acc / l.permute(2, 0, 1)[..., None]).reshape(c, Hq, D)
    lse = (mx + torch.log(l)).permute(2, 0, 1).reshape(c, Hq)
    return out, lse, steps


def ring_backward(comm: Comm, q, k, v, out, lse, dout, qpos, kv_positions, causal, doc):
    """FlashAttention-2 backward distributed over the ring.

    K and V travel around the ring a second time; the dK and dV accumulators of
    each block travel with it, gathering one contribution per rank, and a last
    hop returns them to the block's owner. Returns dq, dk, dv for the local
    q and the local k, v.
    """
    N, r = comm.N, comm.rank
    c, Hq, D = q.shape
    Hkv = k.shape[1]
    g = Hq // Hkv
    scale = 1.0 / math.sqrt(D)
    qg = q.reshape(c, Hkv, g, D)
    dog = dout.reshape(c, Hkv, g, D)
    lse_g = lse.reshape(c, Hkv, g).permute(1, 2, 0)  # (Hkv, g, c)
    Dvec = (dout * out).sum(-1).reshape(c, Hkv, g).permute(1, 2, 0)  # rowsum(dO * O)
    dq = torch.zeros_like(qg)
    kv = torch.cat([k.flatten(), v.flatten()])
    dkv = None
    for i in range(N):
        src = (r - i) % N
        if i < N - 1:
            nxt, wait = comm.ring_exchange(kv, "bwd_kv")
        kk = kv[: k.numel()].reshape(k.shape)
        vv = kv[k.numel():].reshape(v.shape)
        kpos = torch.tensor(kv_positions[src])
        m = mask_for(qpos, kpos, causal, doc)
        dk_blk = torch.zeros_like(kk)
        dv_blk = torch.zeros_like(vv)
        if bool(m.any()):
            s = torch.einsum("qhgd,khd->hgqk", qg, kk) * scale
            p = torch.exp(s - lse_g[..., None]).masked_fill(~m, 0.0)
            dv_blk = torch.einsum("hgqk,qhgd->khd", p, dog)
            dp = torch.einsum("qhgd,khd->hgqk", dog, vv)
            ds = p * (dp - Dvec[..., None])
            dq = dq + torch.einsum("hgqk,khd->qhgd", ds, kk) * scale
            dk_blk = torch.einsum("hgqk,qhgd->khd", ds, qg) * scale
        mine = torch.cat([dk_blk.flatten(), dv_blk.flatten()])
        dkv = mine if i == 0 else dkv + mine
        # The accumulator for block src moves on with the block; after the last
        # step the next rank is src itself, so this send also returns it home.
        sent, dwait = comm.ring_exchange(dkv, "bwd_dkv")
        dkv = dwait()
        if i < N - 1:
            kv = wait()
    dk = dkv[: k.numel()].reshape(k.shape)
    dv = dkv[k.numel():].reshape(v.shape)
    return dq.reshape(c, Hq, D), dk, dv


# ---------------------------------------------------------------------------
# DeepSpeed-Ulysses: all-to-all from sequence-sharded to head-sharded.


class SeqToHead(torch.autograd.Function):
    """(c, H, D) sharded on tokens -> (N c, H / N, D) sharded on heads, and back in backward."""

    @staticmethod
    def forward(ctx, x, comm, tag):
        ctx.comm, ctx.tag = comm, tag
        return _seq_to_head(comm, x, tag + "_fwd")

    @staticmethod
    def backward(ctx, gy):
        return _head_to_seq(ctx.comm, gy, ctx.tag + "_bwd"), None, None


class HeadToSeq(torch.autograd.Function):
    @staticmethod
    def forward(ctx, y, comm, tag):
        ctx.comm, ctx.tag = comm, tag
        return _head_to_seq(comm, y, tag + "_fwd")

    @staticmethod
    def backward(ctx, gx):
        return _seq_to_head(ctx.comm, gx, ctx.tag + "_bwd"), None, None


def _seq_to_head(comm, x, tag):
    N = comm.N
    c, H, D = x.shape
    if H % N:
        raise ValueError(f"Ulysses needs the head count ({H}) to be a multiple of the degree ({N})")
    send = x.reshape(c, N, H // N, D).permute(1, 0, 2, 3).contiguous()  # (N, c, H/N, D): block j -> rank j
    recv = comm.all_to_all(send.reshape(-1), tag).reshape(N, c, H // N, D)  # block j from rank j
    return recv.reshape(N * c, H // N, D)


def _head_to_seq(comm, y, tag):
    N = comm.N
    S, h, D = y.shape
    c = S // N
    send = y.reshape(N, c, h, D).contiguous()  # tokens of rank j -> rank j
    recv = comm.all_to_all(send.reshape(-1), tag).reshape(N, c, h, D)  # head group j from rank j
    return recv.permute(1, 0, 2, 3).reshape(c, N * h, D)


def ulysses(comm, q, k, v, all_positions, causal, doc):
    """q, k, v local (sequence-sharded, requires_grad leaves). all_positions is
    the concatenation of every rank's positions in rank order. Returns local out."""
    qh = SeqToHead.apply(q, comm, "q")
    kh = SeqToHead.apply(k, comm, "k")
    vh = SeqToHead.apply(v, comm, "v")
    pos = torch.tensor(all_positions)
    m = mask_for(pos, pos, causal, doc)
    g = qh.shape[1] // kh.shape[1]
    s = torch.einsum("qhd,khd->hqk", qh, kh.repeat_interleave(g, dim=1)) / math.sqrt(q.shape[-1])
    p = torch.softmax(s.masked_fill(~m, float("-inf")), dim=-1)
    oh = torch.einsum("hqk,khd->qhd", p, vh.repeat_interleave(g, dim=1))
    return HeadToSeq.apply(oh, comm, "o"), int(m.sum()) * qh.shape[1]


# ---------------------------------------------------------------------------
# All-gather K and V, then attend locally (Llama 3, Section 3.3.2).


class GatherSeq(torch.autograd.Function):
    @staticmethod
    def forward(ctx, x, comm, tag):
        ctx.comm, ctx.tag = comm, tag
        return comm.all_gather(x, tag + "_fwd")

    @staticmethod
    def backward(ctx, gy):
        return ctx.comm.reduce_scatter(gy, ctx.tag + "_bwd"), None, None


def allgather_kv(comm, q, k, v, qpos, all_positions, causal, doc):
    kf = GatherSeq.apply(k, comm, "k")
    vf = GatherSeq.apply(v, comm, "v")
    kpos = torch.tensor(all_positions)
    m = mask_for(qpos, kpos, causal, doc)
    g = q.shape[1] // k.shape[1]
    s = torch.einsum("qhd,khd->hqk", q, kf.repeat_interleave(g, dim=1)) / math.sqrt(q.shape[-1])
    p = torch.softmax(s.masked_fill(~m, float("-inf")), dim=-1)
    return torch.einsum("hqk,khd->qhd", p, vf.repeat_interleave(g, dim=1)), int(m.sum())
