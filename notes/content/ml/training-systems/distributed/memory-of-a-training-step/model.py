"""Transformer blocks used by every experiment in this folder.

GPTBlock is the block Korthikanti et al. (2022) count: pre-LayerNorm, fused QKV
projection, eager attention with dropout on the probabilities (attn="eager"),
or F.scaled_dot_product_attention (attn="sdpa"), a 4h GeLU MLP and dropout on
both residual branches. LlamaBlock is the Llama-style block: RMSNorm, separate
Q/K/V projections with grouped-query attention, rotary embeddings, SDPA, a
SwiGLU MLP, no biases and no dropout.

Every forward wraps its operations in lab("name") so that a saved-tensor hook
can attribute each tensor autograd saves to the operation that saved it.
"""
import contextlib
import math

import torch
import torch.nn as nn
import torch.nn.functional as F

LABEL = ["-"]


@contextlib.contextmanager
def lab(name):
    LABEL.append(name)
    try:
        yield
    finally:
        LABEL.pop()


def dropout(x, p):
    # The CUDA path of F.dropout calls native_dropout, which saves a 1-byte
    # bool mask; the CPU path of F.dropout saves a mask in the input's dtype.
    # Calling native_dropout directly gives the CUDA accounting on CPU.
    return torch.native_dropout(x, p, True)[0] if p > 0 else x


class _FusedRMSNormFn(torch.autograd.Function):
    """What aten._fused_rms_norm saves on CUDA: the input, rstd (FP32) and the weight."""

    @staticmethod
    def forward(ctx, x, w, eps):
        xf = x.float()
        rstd = torch.rsqrt(xf.pow(2).mean(-1, keepdim=True) + eps)
        y = (xf * rstd).to(x.dtype) * w.to(x.dtype)
        ctx.save_for_backward(x, rstd, w)
        return y

    @staticmethod
    def backward(ctx, dy):
        x, rstd, w = ctx.saved_tensors
        xf = x.float()
        xhat = xf * rstd
        dyf = dy.float()
        g = dyf * w.float()
        dx = rstd * (g - xhat * (g * xhat).mean(-1, keepdim=True))
        dw = (dyf * xhat).reshape(-1, x.shape[-1]).sum(0)
        return dx.to(x.dtype), dw.to(w.dtype), None


class RMSNorm(nn.Module):
    def __init__(self, h, kind="fused", eps=1e-6):
        super().__init__()
        self.weight = nn.Parameter(torch.ones(h))
        self.kind, self.eps = kind, eps

    def forward(self, x):
        if self.kind == "fused":
            return _FusedRMSNormFn.apply(x, self.weight, self.eps)
        if self.kind == "composite":
            # torch.rms_norm: on CPU (and whenever no fused kernel applies)
            # this is rms_norm_composite in aten/src/ATen/native/layer_norm.cpp.
            return torch.rms_norm(x, (x.shape[-1],), self.weight.to(x.dtype), self.eps)
        # kind == "hf": LlamaRMSNorm.forward from transformers' modeling_llama.py
        input_dtype = x.dtype
        hs = x.to(torch.float32)
        variance = hs.pow(2).mean(-1, keepdim=True)
        hs = hs * torch.rsqrt(variance + self.eps)
        return self.weight.to(input_dtype) * hs.to(input_dtype)


class GPTBlock(nn.Module):
    def __init__(self, h, a, attn="eager", p=0.1):
        super().__init__()
        self.h, self.a, self.attn, self.p = h, a, attn, p
        self.ln1 = nn.LayerNorm(h)
        self.qkv = nn.Linear(h, 3 * h)
        self.proj = nn.Linear(h, h)
        self.ln2 = nn.LayerNorm(h)
        self.fc1 = nn.Linear(h, 4 * h)
        self.fc2 = nn.Linear(4 * h, h)

    def forward(self, x, mask=None):
        b, s, h = x.shape
        a, d = self.a, h // self.a
        with lab("layernorm 1"):
            y = self.ln1(x)
        with lab("QKV projection"):
            qkv = self.qkv(y)
        q, k, v = qkv.view(b, s, 3, a, d).unbind(2)
        q, k, v = (t.transpose(1, 2) for t in (q, k, v))
        if self.attn == "eager":
            with lab("QK^T"):
                att = (q @ k.transpose(-2, -1)) * (1.0 / math.sqrt(d))
            with lab("causal mask"):
                att = att.masked_fill(~mask[:s, :s], float("-inf"))
            with lab("softmax"):
                att = att.softmax(-1)
            with lab("attention dropout"):
                att = dropout(att, self.p)
            with lab("attention over V"):
                y = att @ v
        else:
            with lab("SDPA"):
                y = F.scaled_dot_product_attention(q, k, v, is_causal=True, dropout_p=self.p if self.attn == "sdpa-dropout" else 0.0)
        y = y.transpose(1, 2).reshape(b, s, h)
        with lab("output projection"):
            y = self.proj(y)
        with lab("attention residual dropout"):
            y = dropout(y, self.p if self.attn != "sdpa-dropout" else 0.0)
        x = x + y
        with lab("layernorm 2"):
            y = self.ln2(x)
        with lab("MLP up (fc1)"):
            y = self.fc1(y)
        with lab("GeLU"):
            y = F.gelu(y)
        with lab("MLP down (fc2)"):
            y = self.fc2(y)
        with lab("MLP residual dropout"):
            y = dropout(y, self.p if self.attn != "sdpa-dropout" else 0.0)
        return x + y


def rope_tables(s, d, dtype, base=10000.0):
    inv = 1.0 / (base ** (torch.arange(0, d, 2, dtype=torch.float32) / d))
    f = torch.outer(torch.arange(s, dtype=torch.float32), inv)
    emb = torch.cat((f, f), dim=-1)
    return emb.cos().to(dtype), emb.sin().to(dtype)


def rotate_half(x):
    x1 = x[..., : x.shape[-1] // 2]
    x2 = x[..., x.shape[-1] // 2 :]
    return torch.cat((-x2, x1), dim=-1)


def repeat_kv(x, n):
    b, g, s, d = x.shape
    if n == 1:
        return x
    return x[:, :, None, :, :].expand(b, g, n, s, d).reshape(b, g * n, s, d)


class LlamaBlock(nn.Module):
    def __init__(self, h, a, g, f, norm="fused", gqa="sdpa"):
        super().__init__()
        self.h, self.a, self.g, self.f, self.gqa = h, a, g, f, gqa
        d = h // a
        self.norm1 = RMSNorm(h, norm)
        self.q_proj = nn.Linear(h, a * d, bias=False)
        self.k_proj = nn.Linear(h, g * d, bias=False)
        self.v_proj = nn.Linear(h, g * d, bias=False)
        self.o_proj = nn.Linear(a * d, h, bias=False)
        self.norm2 = RMSNorm(h, norm)
        self.gate_proj = nn.Linear(h, f, bias=False)
        self.up_proj = nn.Linear(h, f, bias=False)
        self.down_proj = nn.Linear(f, h, bias=False)

    def forward(self, x, cos, sin):
        b, s, h = x.shape
        a, g, d = self.a, self.g, h // self.a
        with lab("RMSNorm 1"):
            y = self.norm1(x)
        with lab("Q projection"):
            q = self.q_proj(y)
        with lab("K projection"):
            k = self.k_proj(y)
        with lab("V projection"):
            v = self.v_proj(y)
        q = q.view(b, s, a, d).transpose(1, 2)
        k = k.view(b, s, g, d).transpose(1, 2)
        v = v.view(b, s, g, d).transpose(1, 2)
        with lab("RoPE"):
            q = q * cos + rotate_half(q) * sin
            k = k * cos + rotate_half(k) * sin
        if self.gqa == "repeat":
            with lab("repeat_kv"):
                k, v = repeat_kv(k, a // g), repeat_kv(v, a // g)
        with lab("SDPA"):
            o = F.scaled_dot_product_attention(q, k, v, is_causal=True, enable_gqa=self.gqa == "sdpa")
        o = o.transpose(1, 2).reshape(b, s, h)
        with lab("O projection"):
            o = self.o_proj(o)
        x = x + o
        with lab("RMSNorm 2"):
            y = self.norm2(x)
        with lab("gate projection"):
            gt = self.gate_proj(y)
        with lab("up projection"):
            up = self.up_proj(y)
        with lab("SiLU"):
            gt = F.silu(gt)
        with lab("SiLU * up"):
            m = gt * up
        with lab("down projection"):
            o = self.down_proj(m)
        return x + o


class LlamaModel(nn.Module):
    """Embedding, L Llama blocks, final RMSNorm, untied output layer; returns the loss."""

    def __init__(self, V, h, a, g, f, L, norm="fused", gqa="sdpa"):
        super().__init__()
        self.h, self.a = h, a
        self.embed = nn.Embedding(V, h)
        self.blocks = nn.ModuleList(LlamaBlock(h, a, g, f, norm, gqa) for _ in range(L))
        self.norm = RMSNorm(h, norm)
        self.head = nn.Linear(h, V, bias=False)
        self.block_fn = None  # set by the experiments to wrap a block (checkpointing)

    def forward(self, ids, targets, dtype):
        b, s = ids.shape
        cos, sin = rope_tables(s, self.h // self.a, dtype)
        with lab("embedding"):
            x = self.embed(ids)
        for blk in self.blocks:
            x = self.block_fn(blk, x, cos, sin) if self.block_fn else blk(x, cos, sin)
        with lab("final RMSNorm"):
            x = self.norm(x)
        with lab("output layer"):
            logits = self.head(x)
        with lab("cross-entropy"):
            loss = F.cross_entropy(logits.float().view(-1, logits.shape[-1]), targets.view(-1))
        return loss
