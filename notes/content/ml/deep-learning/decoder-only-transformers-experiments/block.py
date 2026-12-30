"""The decoder block in PyTorch."""
import torch
from einops import rearrange
from torch import nn


class CausalSelfAttention(nn.Module):
    def __init__(self, d, heads):
        super().__init__()
        self.heads = heads
        self.qkv = nn.Linear(d, 3 * d)
        self.out = nn.Linear(d, d)

    def forward(self, x):
        q, k, v = rearrange(
            self.qkv(x), "b t (n h d) -> n b h t d",
            n=3, h=self.heads,
        )
        score = q @ k.mT / k.shape[-1] ** 0.5
        later = torch.ones_like(score, dtype=torch.bool).triu(1)
        score = score.masked_fill(later, float("-inf"))
        y = score.softmax(-1) @ v
        return self.out(rearrange(y, "b h t d -> b t (h d)"))


class Block(nn.Module):
    def __init__(self, d, heads):
        super().__init__()
        self.ln1 = nn.LayerNorm(d)
        self.attn = CausalSelfAttention(d, heads)
        self.ln2 = nn.LayerNorm(d)
        self.mlp = nn.Sequential(
            nn.Linear(d, 4 * d),
            nn.GELU("tanh"),
            nn.Linear(4 * d, d),
        )

    def forward(self, x):
        x = x + self.attn(self.ln1(x))
        x = x + self.mlp(self.ln2(x))
        return x
