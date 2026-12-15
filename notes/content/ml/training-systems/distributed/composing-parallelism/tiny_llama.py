"""A small Llama-style decoder (RMSNorm, GQA attention through SDPA, SwiGLU MLP)
used by the mesh measurements. Shapes are chosen so every TP and FSDP split is
even on 2-way meshes."""
import torch
import torch.nn as nn
import torch.nn.functional as F

CFG = dict(vocab=512, dim=256, n_layers=4, n_heads=8, n_kv_heads=4, ffn=512)


class Attention(nn.Module):
    def __init__(self, dim, n_heads, n_kv_heads):
        super().__init__()
        self.head_dim = dim // n_heads
        self.wq = nn.Linear(dim, n_heads * self.head_dim, bias=False)
        self.wk = nn.Linear(dim, n_kv_heads * self.head_dim, bias=False)
        self.wv = nn.Linear(dim, n_kv_heads * self.head_dim, bias=False)
        self.wo = nn.Linear(n_heads * self.head_dim, dim, bias=False)

    def forward(self, x):
        b, s, _ = x.shape
        # -1 heads: under tensor parallelism each rank holds a subset of the heads.
        q = self.wq(x).view(b, s, -1, self.head_dim).transpose(1, 2)
        k = self.wk(x).view(b, s, -1, self.head_dim).transpose(1, 2)
        v = self.wv(x).view(b, s, -1, self.head_dim).transpose(1, 2)
        o = F.scaled_dot_product_attention(q, k, v, is_causal=True, enable_gqa=True)
        return self.wo(o.transpose(1, 2).reshape(b, s, -1))


class FeedForward(nn.Module):
    def __init__(self, dim, ffn):
        super().__init__()
        self.w1 = nn.Linear(dim, ffn, bias=False)
        self.w3 = nn.Linear(dim, ffn, bias=False)
        self.w2 = nn.Linear(ffn, dim, bias=False)

    def forward(self, x):
        return self.w2(F.silu(self.w1(x)) * self.w3(x))


class Block(nn.Module):
    def __init__(self, c):
        super().__init__()
        self.attention_norm = nn.RMSNorm(c["dim"], eps=1e-5)
        self.attention = Attention(c["dim"], c["n_heads"], c["n_kv_heads"])
        self.ffn_norm = nn.RMSNorm(c["dim"], eps=1e-5)
        self.feed_forward = FeedForward(c["dim"], c["ffn"])

    def forward(self, x):
        h = x + self.attention(self.attention_norm(x))
        return h + self.feed_forward(self.ffn_norm(h))


class TinyLlama(nn.Module):
    """Optional first/last flags let a pipeline stage hold a slice of the model."""

    def __init__(self, c=CFG, layers=None, first=True, last=True):
        super().__init__()
        idx = range(c["n_layers"]) if layers is None else layers
        self.tok_embeddings = nn.Embedding(c["vocab"], c["dim"]) if first else None
        self.layers = nn.ModuleDict({str(i): Block(c) for i in idx})
        self.norm = nn.RMSNorm(c["dim"], eps=1e-5) if last else None
        self.output = nn.Linear(c["dim"], c["vocab"], bias=False) if last else None

    def forward(self, x):
        h = self.tok_embeddings(x) if self.tok_embeddings is not None else x
        for blk in self.layers.values():
            h = blk(h)
        if self.output is not None:
            h = self.output(self.norm(h))
        return h


def full_model(seed=0):
    torch.manual_seed(seed)
    return TinyLlama()


def count_params(c=CFG):
    d, f, v, L = c["dim"], c["ffn"], c["vocab"], c["n_layers"]
    hd = d // c["n_heads"]
    attn = d * c["n_heads"] * hd * 2 + 2 * d * c["n_kv_heads"] * hd
    layer = attn + 3 * d * f + 2 * d
    return dict(layer=layer, embed=v * d, head=v * d, final_norm=d, total=L * layer + 2 * v * d + d)
