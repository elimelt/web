import torch
import torch.nn as nn
from einops import rearrange


class Attention(nn.Module):
    def __init__(self, d, heads):
        super().__init__()
        self.h = heads
        self.wq, self.wk = nn.Linear(d, d), nn.Linear(d, d)
        self.wv, self.wo = nn.Linear(d, d), nn.Linear(d, d)

    def split(self, x):
        return rearrange(x, "b n (h d) -> b h n d", h=self.h)

    def forward(self, writing, reading, causal=False):
        q = self.split(self.wq(writing))
        k = self.split(self.wk(reading))
        v = self.split(self.wv(reading))
        scores = q @ k.transpose(-1, -2) / q.shape[-1] ** 0.5
        if causal:
            later = torch.ones_like(scores).triu(1).bool()
            scores = scores.masked_fill(later, -torch.inf)
        y = scores.softmax(-1) @ v
        return self.wo(rearrange(y, "b h n d -> b n (h d)"))


class DecoderLayer(nn.Module):
    def __init__(self, d, heads, ff):
        super().__init__()
        self.self_attn = Attention(d, heads)
        self.cross_attn = Attention(d, heads)
        self.ff = nn.Sequential(
            nn.Linear(d, ff), nn.ReLU(), nn.Linear(ff, d))
        self.ln1 = nn.LayerNorm(d)
        self.ln2 = nn.LayerNorm(d)
        self.ln3 = nn.LayerNorm(d)

    def forward(self, y, source):
        # Post-norm, as in 2017: add, then normalize.
        y = self.ln1(y + self.self_attn(y, y, causal=True))
        y = self.ln2(y + self.cross_attn(y, source))
        return self.ln3(y + self.ff(y))
