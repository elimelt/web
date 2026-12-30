"""Check prefix_cache.py against a real model, and measure how often a wrong key shows.

  python3 test_prefix_cache.py

Runs stories260K in NumPy. (1) Prompts served through PrefixCache give the
same logits as prompts run whole, and reuse exactly the longest shared run of
full blocks. (2) Over many pairs of prompts that differ in their first
sentence, how often K,V taken from the wrong prompt change the next token. The
page prints prefix_cache.py itself, so there is no copy to check.
"""
import itertools, json, os, struct, random
import numpy as np
from prefix_cache import PrefixCache

HERE = os.path.dirname(os.path.abspath(__file__))


class Llama:
    """stories260K from the packed file, float32 on NumPy."""

    def __init__(self):
        b = open(os.path.join(HERE, "../prefix-caching/stories260k.f16.bin"), "rb").read()
        d, h, self.L, self.H, self.K, V, self.max, n = struct.unpack("8I", b[:32])
        self.pieces = json.loads(b[32:32 + n])
        w = np.frombuffer(b, np.float16, offset=32 + n + n % 2).astype(np.float32)
        self.hd, at = d // self.H, 0
        self.w = {}
        for name, shape in [("emb", (V, d)), ("an", (self.L, d)), ("q", (self.L, d, d)), ("k", (self.L, self.K * self.hd, d)), ("v", (self.L, self.K * self.hd, d)),
                            ("o", (self.L, d, d)), ("fn", (self.L, d)), ("w1", (self.L, h, d)), ("w2", (self.L, d, h)), ("w3", (self.L, h, d)), ("norm", (d,))]:
            size = int(np.prod(shape))
            self.w[name], at = w[at:at + size].reshape(shape), at + size
        assert at == len(w)
        self.freq = 10000.0 ** (-np.arange(0, self.hd, 2) / self.hd)
        self.ids = {p: i for i, (p, _) in reversed(list(enumerate(self.pieces)))}

    def encode(self, text, first=True):
        out = ([1] if first else []) + [self.ids[" "]] + [self.ids[c] for c in text]
        while True:
            best = max(((self.pieces[m][1], -i, m) for i in range(len(out) - 1) if (m := self.ids.get(self.pieces[out[i]][0] + self.pieces[out[i + 1]][0])) is not None), default=None)
            if best is None:
                return out
            out[-best[1]:-best[1] + 2] = [best[2]]

    def rope(self, x, pos):
        a = np.outer(pos, self.freq)[:, None]
        c, s, r, i = np.cos(a), np.sin(a), x[..., 0::2], x[..., 1::2]
        return np.stack([r * c - i * s, r * s + i * c], -1).reshape(x.shape).astype(np.float32)

    def __call__(self, tokens, past):
        """past: list of blocks; a block is an array [tokens, layers, 2, kv heads, head dim]."""
        w, T = self.w, len(tokens)
        old = np.concatenate(past) if past else np.zeros((0, self.L, 2, self.K, self.hd), np.float32)
        n = len(old)
        pos, x = np.arange(n, n + T), w["emb"][tokens]
        new = np.zeros((T, self.L, 2, self.K, self.hd), np.float32)
        rms = lambda x, g: x / np.sqrt((x * x).mean(-1, keepdims=True) + 1e-5) * g
        for l in range(self.L):
            z = rms(x, w["an"][l])
            q = self.rope((z @ w["q"][l].T).reshape(T, self.H, -1), pos)
            new[:, l, 0] = self.rope((z @ w["k"][l].T).reshape(T, self.K, -1), pos)
            new[:, l, 1] = (z @ w["v"][l].T).reshape(T, self.K, -1)
            k, v = (np.repeat(np.concatenate([old[:, l, j], new[:, l, j]]), self.H // self.K, 1) for j in (0, 1))
            a = np.einsum("thd,shd->hts", q, k) / np.sqrt(self.hd)
            a[:, np.arange(n + T)[None] > pos[:, None]] = -np.inf
            a = np.exp(a - a.max(-1, keepdims=True))
            x = x + np.einsum("hts,shd->thd", a / a.sum(-1, keepdims=True), v).reshape(T, -1) @ w["o"][l].T
            z = rms(x, w["fn"][l])
            g = z @ w["w1"][l].T
            x = x + (g / (1 + np.exp(-g)) * (z @ w["w3"][l].T)) @ w["w2"][l].T
        return rms(x[-1:], w["norm"])[0] @ w["emb"].T, new


def check_cache(model):
    rng = random.Random(1)
    pool = [model.encode(s, i == 0) for i, s in enumerate(["Sue was scared.", "Sue was brave.", "Mom gave her a hug.", "Mom saw her face.", "She ran home.", "She was very", "Tim had a big dog."])]
    for size in (1, 4, 16):
        cache, seen, worst = PrefixCache(size), [], 0.0
        for _ in range(60):
            tokens = [1] + [t for s in rng.sample(pool, rng.randint(1, 6)) for t in s if t != 1]
            logits, reused = cache.prefill(model, tokens)
            shared = max((next((i for i, (a, b) in enumerate(zip(tokens, s)) if a != b), min(len(tokens), len(s))) for s in seen), default=0)
            assert reused == min(shared, len(tokens) - 1) // size * size, (size, reused, shared)
            worst = max(worst, float(np.abs(logits - model(tokens, [])[0]).max()))
            seen.append(tokens)
        print(f"block {size:2}: 60 prompts, {len(cache.kv)} blocks stored, largest logit difference {worst:.1e}")
        assert worst < 1e-4


def wrong_key_rate(model):
    """Reuse the middle sentences' K,V from a prompt with another first sentence."""
    first = ["Sue was scared.", "Sue was sad.", "Sue was sick.", "Sue was lost.", "Sue was brave.", "Sue was happy.", "Sue was proud.", "Sue was safe."]
    middle = ["Mom gave her a hug.", "Mom saw her face.", "She ran home.", "She sat down.", "She told her mom."]
    ends = ["She was very", "She felt", "Mom said"]
    total = 0
    seen = {n: [0, 0, 0] for n in (1, 20)}  # tokens compared: [right ones differ, of those changed, changed]

    def answer(past, tokens, n=20):
        out, past = [], list(past)
        for _ in range(n):
            logits, new = model(tokens, past)
            past.append(new)
            tokens = [int(logits.argmax())]
            out += tokens
        return out

    for (x, y), ms, e in itertools.product(itertools.permutations(first, 2), itertools.permutations(middle, 2), ends):
        a, b = model.encode(x), model.encode(y)
        if len(a) != len(b):
            continue
        mid, end = [t for m in ms for t in model.encode(m, False)], model.encode(e, False)
        _, ka = model(a + mid, [])
        _, kb = model(b, [])
        right, wrong, other = answer([], b + mid + end), answer([kb, ka[len(a):]], end), answer([], a + mid + end)
        total += 1
        for n, count in seen.items():
            differ, changed = other[:n] != right[:n], wrong[:n] != right[:n]
            count[0] += differ
            count[1] += differ and changed
            count[2] += changed
    for n, (differ, both, changed) in seen.items():
        print(f"{total} pairs, next {n} tokens: the two prompts' own differ in {differ}; K,V from the wrong prompt changed them in {both} of those, and in {changed} of all")
    assert (total, seen[1][:2], seen[20][:2]) == (600, [118, 22], [402, 77])  # the first is printed in the note


if __name__ == "__main__":
    m = Llama()
    check_cache(m)
    wrong_key_rate(m)
