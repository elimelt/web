"""A Llama-shaped model with random weights, on one CPU thread. Used for its speed and its data flow, not for text."""
import torch
import torch.nn.functional as F

torch.set_num_threads(1)
torch.set_grad_enabled(False)


class Model:
    def __init__(self, d=768, layers=12, heads=12, kv_heads=4, ff=2048, seed=0):
        torch.manual_seed(seed)
        self.d, self.layers, self.heads, self.kv_heads, self.hd = d, layers, heads, kv_heads, d // heads
        w = lambda out, inp: torch.randn(out, inp) * inp ** -0.5
        kv = kv_heads * self.hd
        self.w = [dict(q=w(d, d), k=w(kv, d), v=w(kv, d), o=w(d, d), a=w(ff, d), b=w(ff, d), c=w(d, ff)) for _ in range(layers)]
        self.params = sum(x.numel() for layer in self.w for x in layer.values())
        self.kv_bytes = 2 * layers * kv * 4  # K,V bytes per token, float32

    def layer(self, i, x, past=None):
        """x: tokens by d, following `past`. Returns the layer's output and the new tokens' K,V."""
        w, n = self.w[i], len(x)
        norm = lambda y: y / (y.pow(2).mean(-1, keepdim=True).sqrt() + 1e-6)
        split = lambda y, h: y.view(n, h, self.hd).transpose(0, 1)
        y = norm(x)
        q = split(F.linear(y, w["q"]), self.heads)
        k = split(F.linear(y, w["k"]), self.kv_heads)
        v = split(F.linear(y, w["v"]), self.kv_heads)
        keys = k if past is None else torch.cat([past[0], k], 1)
        vals = v if past is None else torch.cat([past[1], v], 1)
        rep = self.heads // self.kv_heads
        keys, vals = keys.repeat_interleave(rep, 0), vals.repeat_interleave(rep, 0)
        m = keys.shape[1]
        mask = None if m == n else torch.ones(n, m, dtype=torch.bool).tril(m - n)
        a = F.scaled_dot_product_attention(q[None], keys[None], vals[None], attn_mask=mask, is_causal=mask is None)[0]
        x = x + F.linear(a.transpose(0, 1).reshape(n, self.d), w["o"])
        y = norm(x)
        return x + F.linear(F.silu(F.linear(y, w["a"])) * F.linear(y, w["b"]), w["c"]), k, v
