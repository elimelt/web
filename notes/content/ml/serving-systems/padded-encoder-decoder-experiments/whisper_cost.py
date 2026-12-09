"""Time a Whisper-shaped encoder and decoder in NumPy (float32, random weights).

Weights do not change the arithmetic, so the timings measure the cost of the
computation at Whisper's shapes; they say nothing about transcription accuracy.
Shapes follow Table 1 of Radford et al. (2022) and openai/whisper model.py.

Usage:
  python whisper_cost.py encoder <model> <runs> > enc-<model>.json
  python whisper_cost.py decoder <model> <runs> > dec-<model>.json
  python whisper_cost.py profile <model> <runs> > prof-<model>.json
"""
import json, sys, time, platform
import numpy as np

DIMS = {  # n_state, n_head, n_layer (encoder and decoder have equal depth)
    "tiny": (384, 6, 4),
    "base": (512, 8, 6),
    "small": (768, 12, 12),
}
N_MELS, N_FRAMES, N_CTX, N_VOCAB = 80, 3000, 1500, 51865
ENC_T = [50, 100, 250, 500, 750, 1000, 1250, 1500]
DEC_T = [100, 250, 500, 1000, 1500]
F32 = np.float32


def gelu(x):  # tanh approximation; torch uses erf, same cost class
    return 0.5 * x * (1.0 + np.tanh(0.7978845608 * (x + 0.044715 * x * x * x)))


def ln(x, g, b):
    m = x.mean(-1, keepdims=True)
    v = ((x - m) ** 2).mean(-1, keepdims=True)
    return (x - m) / np.sqrt(v + 1e-5) * g + b


def softmax(x):
    x = x - x.max(-1, keepdims=True)
    np.exp(x, out=x)
    x /= x.sum(-1, keepdims=True)
    return x


def sinusoids(length, channels):
    inc = np.log(10000) / (channels // 2 - 1)
    inv = np.exp(-inc * np.arange(channels // 2))
    t = np.arange(length)[:, None] * inv[None, :]
    return np.concatenate([np.sin(t), np.cos(t)], 1).astype(F32)


class Block:
    def __init__(self, d, h, rng, cross=False):
        r = lambda *s: (rng.standard_normal(s) * 0.02).astype(F32)
        self.d, self.h = d, h
        self.wq, self.wk, self.wv, self.wo = r(d, d), r(d, d), r(d, d), r(d, d)
        self.bq, self.bv, self.bo = r(d), r(d), r(d)
        self.w1, self.b1, self.w2, self.b2 = r(d, 4 * d), r(4 * d), r(4 * d, d), r(d)
        self.g = [np.ones(d, F32) for _ in range(3)]
        self.b = [np.zeros(d, F32) for _ in range(3)]
        if cross:
            self.cq, self.ck, self.cv, self.co = r(d, d), r(d, d), r(d, d), r(d, d)
            self.cbq, self.cbv, self.cbo = r(d), r(d), r(d)

    def split_kv(self, k, v):  # (Tk,d) -> (h,hd,Tk), (h,Tk,hd), contiguous
        h, hd = self.h, self.d // self.h
        c = np.ascontiguousarray  # strided views would bypass BLAS in np.matmul
        return c(k.reshape(-1, h, hd).transpose(1, 2, 0)), c(v.reshape(-1, h, hd).transpose(1, 0, 2))

    def attn_split(self, q, k, v):  # q: (Tq,d); k, v already split by split_kv
        h, d = self.h, self.d
        hd = d // h
        q = np.ascontiguousarray((q * (hd ** -0.5)).reshape(-1, h, hd).transpose(1, 0, 2))
        w = softmax(q @ k)  # (h,Tq,Tk)
        return (w @ v).transpose(1, 0, 2).reshape(-1, d)

    def attn(self, q, k, v):  # q: (Tq,d) k,v: (Tk,d)
        return self.attn_split(q, *self.split_kv(k, v))

    def encoder(self, x):
        y = ln(x, self.g[0], self.b[0])
        x = x + self.attn(y @ self.wq + self.bq, y @ self.wk, y @ self.wv + self.bv) @ self.wo + self.bo
        y = ln(x, self.g[1], self.b[1])
        return x + gelu(y @ self.w1 + self.b1) @ self.w2 + self.b2


def conv1d(x, w, b, stride):  # x: (C_in, L), w: (C_out, C_in, 3), padding 1
    xp = np.pad(x, ((0, 0), (1, 1)))
    L = (x.shape[1] + 2 - 3) // stride + 1
    cols = np.stack([xp[:, i: i + stride * (L - 1) + 1: stride] for i in range(3)], 1)  # (C_in,3,L)
    return w.reshape(w.shape[0], -1) @ cols.reshape(-1, L) + b[:, None]


def timeit(fn, runs):
    fn()  # warm-up
    out = []
    for _ in range(runs):
        t0 = time.perf_counter(); fn(); out.append(time.perf_counter() - t0)
    return out


def encoder_bench(model, runs):
    d, h, n = DIMS[model]
    rng = np.random.default_rng(0)
    blocks = [Block(d, h, rng) for _ in range(n)]
    pos = sinusoids(N_CTX, d)
    c1w = (rng.standard_normal((d, N_MELS, 3)) * 0.02).astype(F32)
    c2w = (rng.standard_normal((d, d, 3)) * 0.02).astype(F32)
    cb = np.zeros(d, F32)
    gp, bp = np.ones(d, F32), np.zeros(d, F32)
    mel = rng.standard_normal((N_MELS, N_FRAMES)).astype(F32)
    feats = gelu(conv1d(gelu(conv1d(mel, c1w, cb, 1)), c2w, cb, 2)).T + pos  # (1500,d)

    def stem(frames):
        return lambda: gelu(conv1d(gelu(conv1d(mel[:, :frames], c1w, cb, 1)), c2w, cb, 2))

    def blocks_on(T):
        def run():
            x = feats[:T].copy()  # kept tokens carry their own positional embedding
            for b in blocks:
                x = b.encoder(x)
            return ln(x, gp, bp)
        return run

    res = {"model": model, "d": d, "heads": h, "layers": n, "runs": runs, "blocks": {}, "stem": {}}
    for T in ENC_T:
        res["blocks"][T] = timeit(blocks_on(T), runs)
        res["stem"][T] = timeit(stem(2 * T), runs)
        print(f"{model} T={T} blocks median {np.median(res['blocks'][T])*1e3:.1f} ms", file=sys.stderr)
    return res


def decoder_bench(model, runs, steps=24, prefix=4):
    d, h, n = DIMS[model]
    rng = np.random.default_rng(1)
    blocks = [Block(d, h, rng, cross=True) for _ in range(n)]
    emb = (rng.standard_normal((N_VOCAB, d)) * 0.02).astype(F32)
    gp, bp = np.ones(d, F32), np.zeros(d, F32)
    res = {"model": model, "steps": steps, "prefix": prefix, "runs": runs, "cross_kv": {}, "per_step": {}}
    for T in DEC_T:
        xa = rng.standard_normal((T, d)).astype(F32)

        def cross_kv():  # once per window, stored in the layout attention reads
            return [b.split_kv(xa @ b.ck, xa @ b.cv + b.cbv) for b in blocks]

        res["cross_kv"][T] = timeit(cross_kv, runs)
        kv = cross_kv()

        def decode():
            cache = [([], []) for _ in blocks]
            tok = 0
            for s in range(prefix + steps):
                x = emb[tok][None, :].copy()
                for b, (ks, vs), (ck, cv) in zip(blocks, cache, kv):
                    y = ln(x, b.g[0], b.b[0])
                    ks.append(y @ b.wk); vs.append(y @ b.wv + b.bv)
                    x = x + b.attn(y @ b.wq + b.bq, np.concatenate(ks), np.concatenate(vs)) @ b.wo + b.bo
                    y = ln(x, b.g[1], b.b[1])
                    x = x + b.attn_split(y @ b.cq + b.cbq, ck, cv) @ b.co + b.cbo
                    y = ln(x, b.g[2], b.b[2])
                    x = x + gelu(y @ b.w1 + b.b1) @ b.w2 + b.b2
                logits = ln(x, gp, bp) @ emb.T
                tok = int(logits.argmax()) % N_VOCAB
            return tok

        t = timeit(decode, runs)
        res["per_step"][T] = [x / (prefix + steps) for x in t]
        print(f"{model} dec T={T} per-step median {np.median(res['per_step'][T])*1e3:.2f} ms", file=sys.stderr)
    return res


def profile_bench(model, runs, Ts=(250, 1500)):
    """Split one encoder block's time into its parts at a few lengths."""
    d, h, _ = DIMS[model]
    rng = np.random.default_rng(2)
    b = Block(d, h, rng)
    hd = d // h
    res = {"model": model, "runs": runs, "parts": {}}
    for T in Ts:
        x = rng.standard_normal((T, d)).astype(F32)
        y = ln(x, b.g[0], b.b[0])
        c = np.ascontiguousarray
        q = c((y @ b.wq).reshape(T, h, hd).transpose(1, 0, 2))
        k = c((y @ b.wk).reshape(T, h, hd).transpose(1, 2, 0))
        v = c((y @ b.wv).reshape(T, h, hd).transpose(1, 0, 2))
        s = q @ k
        parts = {
            "projections": lambda: (y @ b.wq, y @ b.wk, y @ b.wv, y @ b.wo),
            "mlp": lambda: gelu(y @ b.w1 + b.b1) @ b.w2,
            "qk": lambda: q @ k,
            "softmax": lambda: softmax(s.copy()),
            "copy": lambda: s.copy(),  # subtract: softmax works on a copy
            "av": lambda: s @ v,
        }
        res["parts"][T] = {name: timeit(fn, runs) for name, fn in parts.items()}
        med = {n: round(float(np.median(t)) * 1e3, 2) for n, t in res["parts"][T].items()}
        print(f"{model} T={T} {med}", file=sys.stderr)
    return res


if __name__ == "__main__":
    kind, model, runs = sys.argv[1], sys.argv[2], int(sys.argv[3])
    out = {"encoder": encoder_bench, "decoder": decoder_bench, "profile": profile_bench}[kind](model, runs)
    out["numpy"] = np.__version__
    out["python"] = platform.python_version()
    json.dump(out, sys.stdout, indent=1)
