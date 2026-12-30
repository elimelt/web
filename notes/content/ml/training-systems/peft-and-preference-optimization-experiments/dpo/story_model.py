"""stories260K (Karpathy, MIT) in PyTorch, with LoRA adapters on its four attention projections."""
import json, os, struct
import numpy as np
import torch
import torch.nn.functional as F
from adapter import Adapted

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../serving-systems/prefix-caching/stories260k.f16.bin")


class Stories(torch.nn.Module):
    temp = 1.0  # sampling temperature

    def __init__(self, rank=4, bits=None):
        super().__init__()
        b = open(FILE, "rb").read()
        d, h, self.L, self.H, self.K, V, _, n = struct.unpack("8I", b[:32])
        self.pieces = json.loads(b[32:32 + n])
        self.ids = {p: i for i, (p, _) in reversed(list(enumerate(self.pieces)))}
        raw = np.frombuffer(b, np.float16, offset=32 + n + n % 2).astype(np.float32)
        self.frozen, self.hd, at = len(raw), d // self.H, 0
        w = {}
        for name, shape in [("emb", (V, d)), ("an", (self.L, d)), ("q", (self.L, d, d)), ("k", (self.L, self.K * self.hd, d)), ("v", (self.L, self.K * self.hd, d)),
                            ("o", (self.L, d, d)), ("fn", (self.L, d)), ("w1", (self.L, h, d)), ("w2", (self.L, d, h)), ("w3", (self.L, h, d)), ("norm", (d,))]:
            size = int(np.prod(shape))
            w[name], at = torch.from_numpy(raw[at:at + size].reshape(shape).copy()), at + size
        assert at == len(raw)
        self.w = w
        self.ad = torch.nn.ModuleList(torch.nn.ModuleDict({k: Adapted(w[k][l].clone(), rank) for k in "qkvo"}) for l in range(self.L))
        self.freq = 10000.0 ** (-torch.arange(0, self.hd, 2) / self.hd)

    def encode(self, text):
        out = [1, self.ids[" "]] + [self.ids[c] for c in text]
        while True:
            best = max(((self.pieces[m][1], -i, m) for i in range(len(out) - 1) if (m := self.ids.get(self.pieces[out[i]][0] + self.pieces[out[i + 1]][0])) is not None), default=None)
            if best is None:
                return out
            out[-best[1]:-best[1] + 2] = [best[2]]

    def decode(self, ids):
        return "".join(self.pieces[i][0] for i in ids)

    def rope(self, x, start):
        a = torch.outer(torch.arange(start, start + x.shape[2]).float(), self.freq)
        c, s, u, v = a.cos(), a.sin(), x[..., 0::2], x[..., 1::2]
        return torch.stack([u * c - v * s, u * s + v * c], -1).flatten(-2)

    def forward(self, t, past=None):
        """Logits for every token of t [batch, tokens]. past, a list, is extended in place with each layer's K,V."""
        w, (B, T) = self.w, t.shape
        x, start = w["emb"][t], past[0][0].shape[2] if past else 0
        rms = lambda x, g: x / torch.sqrt((x * x).mean(-1, keepdim=True) + 1e-5) * g
        for l, ad in enumerate(self.ad):
            z = rms(x, w["an"][l])
            q, k, v = (ad[n](z).view(B, T, -1, self.hd).transpose(1, 2) for n in "qkv")
            q, k = self.rope(q, start), self.rope(k, start)
            if past is not None:
                if start:
                    k, v = torch.cat([past[l][0], k], 2), torch.cat([past[l][1], v], 2)
                    past[l] = (k, v)
                else:
                    past.append((k, v))
            k, v = (a.repeat_interleave(self.H // self.K, 1) for a in (k, v))
            y = F.scaled_dot_product_attention(q, k, v, is_causal=T > 1)
            x = x + ad["o"](y.transpose(1, 2).reshape(B, T, -1))
            z = rms(x, w["fn"][l])
            x = x + (F.silu(z @ w["w1"][l].T) * (z @ w["w3"][l].T)) @ w["w2"][l].T
        return rms(x, w["norm"]) @ w["emb"].T

    @torch.no_grad()
    def sample(self, prompt, n, length, gen):
        """n continuations of one prompt (or one each of prompts of equal length), as whole token rows."""
        t = torch.tensor(prompt)
        t = t.repeat(n, 1) if t.dim() == 1 else t.repeat_interleave(n, 0)
        past, new = [], t
        for _ in range(length):
            p = torch.softmax(self(new, past)[:, -1] / self.temp, -1)
            new = torch.multinomial(p, 1, generator=gen)
            t = torch.cat([t, new], 1)
        return t

    def log_prob(self, rows):
        """Log-probability of the answer in each row; rows is (tokens padded on the right, answer start, answer end)."""
        t, a, b = rows
        lp = torch.log_softmax(self(t[:, :-1]), -1).gather(2, t[:, 1:, None])[..., 0]
        at = torch.arange(1, t.shape[1])
        return (lp * ((at >= a[:, None]) & (at < b[:, None]))).sum(1)
