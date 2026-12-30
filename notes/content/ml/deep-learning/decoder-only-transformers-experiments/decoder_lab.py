"""A character-level decoder-only transformer in NumPy, with a hand-written
backward pass, trained on tinyshakespeare; plus a KV-cache timing benchmark.

The model follows GPT-2 at a small size: learned token and position
embeddings, pre-norm blocks

    h = x + Attn(LN(x)),   x' = h + MLP(LN(h)),   MLP(u) = W2 GELU(W1 u + b1) + b2

with causal multi-head attention, a final LayerNorm, an unembedding tied to
the token embedding, the tanh form of GELU, N(0, 0.02) initialisation and
residual projections scaled by 1/sqrt(2L). `--pe nope` drops the position
embedding (Haviv et al., 2022).

Data: data/tinyshakespeare/input.txt from github.com/karpathy/char-rnn
(1,115,394 bytes, sha256 86c4e6aa9db7c042ec79f339dcb96d42b0075e16b8fc2e86bf0ca57e2dc565ed),
split 90/10 as in the recurrent-neural-networks note.

Commands (cores 0,1 for training, 2,3 under the bench lock for timing):

  python3 decoder_lab.py gradcheck
  for s in 0 1 2; do for pe in learned nope; do
    OPENBLAS_NUM_THREADS=1 taskset -c 0,1 nice -n 10 python3 decoder_lab.py train \
      --pe $pe --seed $s --data input.txt --out runs/$pe-s$s.json \
      $( [ $s = 0 ] && [ $pe = learned ] && echo --save model-s0.npz )
  done; done
  python3 decoder_lab.py export --weights model-s0.npz --data input.txt --outdir figure
  OPENBLAS_NUM_THREADS=1 flock /tmp/locks/bench.lock taskset -c 2,3 \
      python3 decoder_lab.py kvbench --out kvbench.json   # run twice: kvbench.json, kvbench-2.json
  python3 decoder_lab.py heads --weights model-s0.npz --data input.txt --out heads.json
  python3 decoder_lab.py params
  python3 summarize.py runs/*.json kvbench.json kvbench-2.json heads.json figure/quantization.json > summary.json
"""

import argparse
import gzip
import json
import math
import os
import platform
import struct
import time

import numpy as np

# ---- model ----------------------------------------------------------------------


def init_params(V, d, L, T, rng, nope=False, dtype=np.float32):
    n = lambda *s, std=0.02: (rng.standard_normal(s) * std).astype(dtype)
    p = {"wte": n(V, d)}
    if not nope:
        p["wpe"] = n(T, d, std=0.01)
    for l in range(L):
        p.update({
            f"{l}.ln1.g": np.ones(d, dtype), f"{l}.ln1.b": np.zeros(d, dtype),
            f"{l}.qkv.w": n(d, 3 * d), f"{l}.qkv.b": np.zeros(3 * d, dtype),
            f"{l}.proj.w": n(d, d, std=0.02 / np.sqrt(2 * L)), f"{l}.proj.b": np.zeros(d, dtype),
            f"{l}.ln2.g": np.ones(d, dtype), f"{l}.ln2.b": np.zeros(d, dtype),
            f"{l}.fc.w": n(d, 4 * d), f"{l}.fc.b": np.zeros(4 * d, dtype),
            f"{l}.out.w": n(4 * d, d, std=0.02 / np.sqrt(2 * L)), f"{l}.out.b": np.zeros(d, dtype),
        })
    p["lnf.g"] = np.ones(d, dtype)
    p["lnf.b"] = np.zeros(d, dtype)
    return p


def n_layers(p):
    return 1 + max(int(k.split(".")[0]) for k in p if k[0].isdigit())


EPS = 1e-5
C_GELU = math.sqrt(2.0 / math.pi)  # a Python float: a NumPy float64 scalar would promote float32 arrays


def ln_fwd(x, g, b):
    mu = x.mean(-1, keepdims=True)
    xc = x - mu
    var = (xc * xc).mean(-1, keepdims=True)
    rstd = 1.0 / np.sqrt(var + EPS)
    xh = xc * rstd
    return xh * g + b, (xh, rstd, g)


def ln_bwd(dy, cache):
    xh, rstd, g = cache
    dg = (dy * xh).reshape(-1, xh.shape[-1]).sum(0)
    db = dy.reshape(-1, xh.shape[-1]).sum(0)
    dxh = dy * g
    dx = rstd * (dxh - dxh.mean(-1, keepdims=True) - xh * (dxh * xh).mean(-1, keepdims=True))
    return dx, dg, db


def gelu_fwd(x):
    x2 = x * x  # x * x * x: float32 x ** 3 is about 90 times slower in NumPy
    t = np.tanh(x * (C_GELU + C_GELU * 0.044715 * x2))
    return 0.5 * x * (1 + t), (x, x2, t)


def gelu_bwd(dy, cache):
    x, x2, t = cache
    du = C_GELU + (3 * C_GELU * 0.044715) * x2
    return dy * (0.5 * (1 + t) + 0.5 * x * (1 - t * t) * du)


def softmax(s):
    s = s - s.max(-1, keepdims=True)
    e = np.exp(s)
    return e / e.sum(-1, keepdims=True)


def forward(p, X, H, cache=False, last_only=False, causal=True):
    """X: (B, T) int. Returns logits (B, T, V) and the attention maps
    (L, B, H, T, T), or, if cache, everything the backward pass needs. With
    last_only, only the last position's logits are computed and no maps kept.
    causal=False leaves out the mask, so every position reads every other."""
    B, T = X.shape
    d = p["wte"].shape[1]
    L = n_layers(p)
    dh = d // H
    x = p["wte"][X]
    if "wpe" in p:
        x = x + p["wpe"][:T]
    mask = np.triu(np.ones((T, T), bool), 1) & causal
    caches, maps = [], []
    for l in range(L):
        a_in, c_ln1 = ln_fwd(x, p[f"{l}.ln1.g"], p[f"{l}.ln1.b"])
        qkv = a_in @ p[f"{l}.qkv.w"] + p[f"{l}.qkv.b"]
        q, k, v = np.split(qkv.reshape(B, T, 3, H, dh).transpose(2, 0, 3, 1, 4), 3)
        q, k, v = q[0], k[0], v[0]  # (B, H, T, dh)
        s = q @ k.transpose(0, 1, 3, 2) / math.sqrt(dh)
        s = np.where(mask, -np.inf, s)
        A = softmax(s)
        y = (A @ v).transpose(0, 2, 1, 3).reshape(B, T, d)
        x = x + y @ p[f"{l}.proj.w"] + p[f"{l}.proj.b"]
        m_in, c_ln2 = ln_fwd(x, p[f"{l}.ln2.g"], p[f"{l}.ln2.b"])
        f = m_in @ p[f"{l}.fc.w"] + p[f"{l}.fc.b"]
        gact, c_gelu = gelu_fwd(f)
        x = x + gact @ p[f"{l}.out.w"] + p[f"{l}.out.b"]
        if not last_only:
            maps.append(A)
        if cache:
            caches.append((a_in, c_ln1, q, k, v, A, y, m_in, c_ln2, c_gelu, gact))
    if last_only:
        hf, _ = ln_fwd(x[:, -1], p["lnf.g"], p["lnf.b"])
        return hf @ p["wte"].T, None
    hf, c_lnf = ln_fwd(x, p["lnf.g"], p["lnf.b"])
    logits = hf @ p["wte"].T
    if not cache:
        return logits, np.stack(maps)
    return logits, (X, caches, hf, c_lnf, H)


def xent(logits, Y):
    pr = softmax(logits.astype(np.float64))
    B, T, V = pr.shape
    ll = np.log(pr.reshape(-1, V)[np.arange(B * T), Y.reshape(-1)])
    return -ll.mean(), pr


def backward(p, fc, pr, Y):
    X, caches, hf, c_lnf, H = fc
    B, T = X.shape
    d = p["wte"].shape[1]
    dh = d // H
    g = {k: np.zeros_like(v) for k, v in p.items()}
    dlog = pr.copy()
    dlog.reshape(-1, dlog.shape[-1])[np.arange(B * T), Y.reshape(-1)] -= 1
    dlog = (dlog / (B * T)).astype(p["wte"].dtype)
    g["wte"] += dlog.reshape(-1, dlog.shape[-1]).T @ hf.reshape(-1, d)
    dhf = dlog @ p["wte"]
    dx, g["lnf.g"], g["lnf.b"] = ln_bwd(dhf, c_lnf)
    for l in reversed(range(len(caches))):
        a_in, c_ln1, q, k, v, A, y, m_in, c_ln2, c_gelu, gact = caches[l]
        # MLP
        g[f"{l}.out.w"] = gact.reshape(-1, 4 * d).T @ dx.reshape(-1, d)
        g[f"{l}.out.b"] = dx.reshape(-1, d).sum(0)
        dg_ = dx @ p[f"{l}.out.w"].T
        df = gelu_bwd(dg_, c_gelu)
        g[f"{l}.fc.w"] = m_in.reshape(-1, d).T @ df.reshape(-1, 4 * d)
        g[f"{l}.fc.b"] = df.reshape(-1, 4 * d).sum(0)
        dm = df @ p[f"{l}.fc.w"].T
        dm, g[f"{l}.ln2.g"], g[f"{l}.ln2.b"] = ln_bwd(dm, c_ln2)
        dx = dx + dm
        # attention
        g[f"{l}.proj.w"] = y.reshape(-1, d).T @ dx.reshape(-1, d)
        g[f"{l}.proj.b"] = dx.reshape(-1, d).sum(0)
        dy = (dx @ p[f"{l}.proj.w"].T).reshape(B, T, H, dh).transpose(0, 2, 1, 3)
        dA = dy @ v.transpose(0, 1, 3, 2)
        dv = A.transpose(0, 1, 3, 2) @ dy
        ds = A * (dA - (dA * A).sum(-1, keepdims=True)) / math.sqrt(dh)
        dq = ds @ k
        dk = ds.transpose(0, 1, 3, 2) @ q
        dqkv = np.stack([dq, dk, dv]).transpose(1, 3, 0, 2, 4).reshape(B, T, 3 * d)
        g[f"{l}.qkv.w"] = a_in.reshape(-1, d).T @ dqkv.reshape(-1, 3 * d)
        g[f"{l}.qkv.b"] = dqkv.reshape(-1, 3 * d).sum(0)
        da = dqkv @ p[f"{l}.qkv.w"].T
        da, g[f"{l}.ln1.g"], g[f"{l}.ln1.b"] = ln_bwd(da, c_ln1)
        dx = dx + da
    np.add.at(g["wte"], X.reshape(-1), dx.reshape(-1, d))
    if "wpe" in p:
        g["wpe"][:T] += dx.sum(0)
    return g


# ---- incremental decoding with a KV cache ---------------------------------------


class KVDecoder:
    """Processes one token at a time. Each layer's keys and values go into a
    preallocated cache (L, H, T_max, d_head); a step computes one new row per
    layer and head and reads the earlier rows unchanged."""

    def __init__(self, p, H, t_max=None):
        self.p, self.H = p, H
        self.L = n_layers(p)
        self.d = p["wte"].shape[1]
        t_max = t_max or (p["wpe"].shape[0] if "wpe" in p else 1024)
        dh = self.d // H
        self.K = np.zeros((self.L, H, t_max, dh), p["wte"].dtype)
        self.V = np.zeros_like(self.K)
        self.t = 0

    def step(self, tok):
        p, H, d, t = self.p, self.H, self.d, self.t
        dh = d // H
        x = p["wte"][tok] + (p["wpe"][t] if "wpe" in p else 0)
        rows = []
        for l in range(self.L):
            a, _ = ln_fwd(x, p[f"{l}.ln1.g"], p[f"{l}.ln1.b"])
            q, k, v = np.split(a @ p[f"{l}.qkv.w"] + p[f"{l}.qkv.b"], 3)
            self.K[l, :, t] = k.reshape(H, dh)  # the only new row
            self.V[l, :, t] = v.reshape(H, dh)
            Kc, Vc = self.K[l, :, : t + 1], self.V[l, :, : t + 1]  # rows 0..t-1 reused
            s = np.einsum("hd,htd->ht", q.reshape(H, dh), Kc) / math.sqrt(dh)
            A = softmax(s)
            y = np.einsum("ht,htd->hd", A, Vc).reshape(d)
            x = x + y @ p[f"{l}.proj.w"] + p[f"{l}.proj.b"]
            m, _ = ln_fwd(x, p[f"{l}.ln2.g"], p[f"{l}.ln2.b"])
            x = x + gelu_fwd(m @ p[f"{l}.fc.w"] + p[f"{l}.fc.b"])[0] @ p[f"{l}.out.w"] + p[f"{l}.out.b"]
            rows.append(A)
        self.t += 1
        hf, _ = ln_fwd(x, p["lnf.g"], p["lnf.b"])
        return hf @ p["wte"].T, rows


# ---- data -----------------------------------------------------------------------


def load(path):
    text = open(path, encoding="utf-8").read()
    chars = sorted(set(text))
    stoi = {c: i for i, c in enumerate(chars)}
    data = np.array([stoi[c] for c in text], dtype=np.int64)
    n = int(0.9 * len(data))
    return data[:n], data[n:], chars


def evaluate(p, H, val, T, stride=None, B=64, causal=True):
    """Mean cross-entropy (nats per character) over the validation split.
    Windows of T characters advance by `stride`; the first window scores every
    position, later ones only their last `stride` positions, so every character
    after the first T - stride is predicted from at least T - stride characters."""
    stride = stride or T // 2
    starts = list(range(0, len(val) - T - 1 + 1, stride))
    tot, n = 0.0, 0
    for i in range(0, len(starts), B):
        st = starts[i:i + B]
        X = np.stack([val[s:s + T] for s in st])
        Y = np.stack([val[s + 1:s + T + 1] for s in st])
        logits, _ = forward(p, X, H, causal=causal)
        pr = softmax(logits.astype(np.float64))
        lp = np.log(np.take_along_axis(pr, Y[..., None], -1)[..., 0])
        for j, s in enumerate(st):
            sl = lp[j] if s == 0 else lp[j, T - stride:]
            tot -= sl.sum(); n += sl.size
    return tot / n


# ---- commands -------------------------------------------------------------------


def cmd_gradcheck(args):
    rng = np.random.default_rng(0)
    for nope in (False, True):
        p = init_params(11, 16, 2, 8, rng, nope=nope, dtype=np.float64)
        for k in p:  # move LN params off 1/0 so their gradients are exercised
            p[k] = p[k] + rng.standard_normal(p[k].shape) * 0.1
        X = rng.integers(0, 11, (3, 8)); Y = rng.integers(0, 11, (3, 8))
        logits, fc = forward(p, X, 4, cache=True)
        loss, pr = xent(logits, Y)
        g = backward(p, fc, pr, Y)
        worst = 0.0
        for k in p:
            flat = p[k].reshape(-1)
            for i in rng.choice(flat.size, min(6, flat.size), replace=False):
                old = flat[i]
                flat[i] = old + 1e-5; lp_ = xent(forward(p, X, 4)[0], Y)[0]
                flat[i] = old - 1e-5; lm_ = xent(forward(p, X, 4)[0], Y)[0]
                flat[i] = old
                num = (lp_ - lm_) / 2e-5
                an = g[k].reshape(-1)[i]
                worst = max(worst, abs(num - an) / max(1e-8, abs(num) + abs(an)))
        # the KV-cache decoder must reproduce the full causal forward pass
        dec = KVDecoder(p, 4)
        inc = np.stack([dec.step(t)[0] for t in X[0]])
        kv_err = float(np.abs(inc - logits[0]).max())
        print(f"nope={nope} worst relative gradient error {worst:.2e}; kv-cache max |dlogit| {kv_err:.2e}")


def cmd_train(args):
    rng = np.random.default_rng(args.seed)
    tr, val, chars = load(args.data)
    V, T, B, H = len(chars), args.ctx, args.batch, args.heads
    p = init_params(V, args.d, args.layers, T, rng, nope=args.pe == "nope")
    nparams = int(sum(v.size for v in p.values()))
    m = {k: np.zeros_like(v) for k, v in p.items()}
    v2 = {k: np.zeros_like(v) for k, v in p.items()}
    b1, b2, eps = 0.9, 0.999, 1e-8
    causal = args.mask == "causal"
    rec = {"pe": args.pe, "mask": args.mask, "seed": args.seed, "d": args.d, "layers": args.layers, "heads": H,
           "ctx": T, "params": nparams, "batch": B, "lr": args.lr, "warmup": args.warmup,
           "clip": args.clip, "steps": args.steps, "vocab": V, "train_chars": int(len(tr)),
           "val_chars": int(len(val)), "log": [], "evals": []}
    t0 = time.process_time(); w0 = time.time()
    run_loss, gns, clipped = [], [], 0
    for step in range(1, args.steps + 1):
        st = rng.integers(0, len(tr) - T - 1, B)
        X = np.stack([tr[s:s + T] for s in st]); Y = np.stack([tr[s + 1:s + T + 1] for s in st])
        logits, fc = forward(p, X, H, cache=True, causal=causal)
        loss, pr = xent(logits, Y)
        g = backward(p, fc, pr, Y)
        gn = float(np.sqrt(sum((x.astype(np.float64) ** 2).sum() for x in g.values())))
        run_loss.append(float(loss)); gns.append(gn)
        scale = 1.0
        if gn > args.clip:
            scale = args.clip / gn; clipped += 1
        lr = args.lr * min(1.0, step / args.warmup) * 0.5 * (1 + np.cos(np.pi * step / args.steps))
        for k in p:
            gk = g[k] * scale
            m[k] = b1 * m[k] + (1 - b1) * gk
            v2[k] = b2 * v2[k] + (1 - b2) * gk * gk
            mh = m[k] / (1 - b1 ** step); vh = v2[k] / (1 - b2 ** step)
            p[k] -= (lr * mh / (np.sqrt(vh) + eps)).astype(p[k].dtype)
        if step % args.log_every == 0:
            rec["log"].append({"step": step, "train": float(np.mean(run_loss)),
                               "gnorm_median": float(np.median(gns)), "gnorm_max": float(np.max(gns))})
            run_loss, gns = [], []
        if step % args.eval_every == 0 or step == args.steps:
            ev = evaluate(p, H, val, T, causal=causal)
            rec["evals"].append({"step": step, "val": ev})
            print(f"{args.pe} s{args.seed} step {step} val {ev:.4f} cpu {time.process_time()-t0:.0f}s", flush=True)
    rec["clipped_frac"] = clipped / args.steps
    rec["cpu_seconds"] = time.process_time() - t0
    rec["wall_seconds"] = time.time() - w0
    rec["val_final"] = rec["evals"][-1]["val"]
    rec["val_nonoverlap"] = evaluate(p, H, val, T, stride=T, causal=causal)
    rec["env"] = {"python": platform.python_version(), "numpy": np.__version__, "machine": platform.machine()}
    json.dump(rec, open(args.out, "w"))
    if args.save:
        np.savez(args.save, heads=H, chars=np.array(chars), **p)


BLOCK = ["ln1.g", "ln1.b", "qkv.w", "qkv.b", "proj.w", "proj.b",
         "ln2.g", "ln2.b", "fc.w", "fc.b", "out.w", "out.b"]


def quantize(w):
    """int8 with one float32 scale per output column (the last axis)."""
    w2 = w.reshape(-1, w.shape[-1]) if w.ndim > 1 else w.reshape(1, -1)
    s = np.abs(w2).max(0) / 127.0
    s[s == 0] = 1.0
    q = np.clip(np.round(w2 / s), -127, 127).astype(np.int8)
    return q, s.astype(np.float32)


def cmd_export(args):
    """Writes model.bin.gz (int8 weights, float32 per-column scales; vectors such
    as LayerNorm gains and biases stay float32), the dequantized model's
    validation loss, and reference outputs that the browser model is tested
    against."""
    z = np.load(args.weights)
    H = int(z["heads"]); chars = [str(c) for c in z["chars"]]
    p = {k: z[k].astype(np.float32) for k in z.files if k not in ("heads", "chars")}
    L = n_layers(p)
    keys = ["wte", "wpe"] + [f"{l}.{n}" for l in range(L) for n in BLOCK] + ["lnf.g", "lnf.b"]
    vocab = "".join(chars).encode("utf-8")
    d = p["wte"].shape[1]; T = p["wpe"].shape[0]
    out = bytearray(b"DECT")
    out += struct.pack("<6I", len(chars), d, L, H, T, len(vocab)) + vocab
    deq = {}
    for k in keys:
        w = p[k]
        if w.ndim == 2:
            q, s = quantize(w)
            out += q.tobytes() + s.tobytes()
            deq[k] = (q.astype(np.float32) * s).reshape(w.shape)
        else:
            out += w.astype("<f4").tobytes()
            deq[k] = w.astype(np.float32)
    os.makedirs(args.outdir, exist_ok=True)
    with open(os.path.join(args.outdir, "model.bin.gz"), "wb") as f:
        f.write(gzip.compress(bytes(out), compresslevel=9, mtime=0))
    _, val, _ = load(args.data)
    qinfo = {"bytes_raw": len(out), "val_float32": evaluate(p, H, val, T), "val_int8": evaluate(deq, H, val, T),
             "keys": keys}
    json.dump(qinfo, open(os.path.join(args.outdir, "quantization.json"), "w"), indent=1)
    # Reference runs in float64 from the dequantized weights, decoded the way
    # the figure decodes: prefill the prompt, then G greedy decode steps, each
    # processing the previous step's choice; the last choice is only predicted.
    p64 = {k: v.astype(np.float64) for k, v in deq.items()}
    stoi = {c: i for i, c in enumerate(chars)}

    def run(prompt):
        ids = [stoi[c] for c in prompt]
        dec = KVDecoder(p64, H)
        outs = [dec.step(t) for t in ids]
        for _ in range(args.gen):
            outs.append(dec.step(int(np.argmax(outs[-1][0]))))
            ids.append(int(np.argmax(outs[-2][0])))
        nxt = int(np.argmax(outs[-1][0]))
        lg, _ = forward(p64, np.array([ids]), H)
        kv = np.stack([o[0] for o in outs])
        pr = softmax(kv)
        top = [[[int(i), round(float(pr[t][i]), 6)] for i in np.argsort(-pr[t], kind="stable")[:3]] for t in range(len(ids))]
        rows = [[[np.round(o[1][l][h], 6).tolist() for o in outs] for h in range(H)] for l in range(L)]
        return {"prompt": prompt, "ids": ids, "next": nxt, "top": top, "rows": rows,
                "kv_vs_full_max_abs": float(np.abs(kv - lg[0]).max())}

    checks = [run(pr_) for pr_ in args.prompts]
    json.dump({"chars": "".join(chars), "gen": args.gen, "checks": checks},
              open(os.path.join(args.outdir, "figure-check.json"), "w"), separators=(",", ":"))
    first = checks[0]
    l0, h0 = args.show
    initial = {"chars": "".join(chars), "gen": args.gen, "prompt": first["prompt"], "ids": first["ids"], "next": first["next"], "top": first["top"],
               "layer": l0, "head": h0, "rows": [[round(x, 4) for x in r] for r in first["rows"][l0][h0]]}
    json.dump(initial, open(os.path.join(args.outdir, "initial.json"), "w"), separators=(",", ":"))
    print(json.dumps({k: v for k, v in qinfo.items() if k != "keys"}))
    for c in checks:
        print(repr(c["prompt"]), "->", repr("".join(chars[i] for i in c["ids"][len(c["prompt"]):] + [c["next"]])),
              f"kv-vs-full {c['kv_vs_full_max_abs']:.1e}")


def cmd_kvbench(args):
    """Wall time of one decode step at context length t for a GPT-2-small-shaped
    model (random weights): with a KV cache (one new row per layer) against a
    full causal forward pass over all t tokens (the last position's logits)."""
    rng = np.random.default_rng(0)
    V, d, L, H = 50257, 768, 12, 12
    p = init_params(V, d, L, 1024, rng)
    res = {"shape": {"V": V, "d": d, "L": L, "H": H}, "rows": [],
           "env": {"python": platform.python_version(), "numpy": np.__version__}}
    for t in args.lengths:
        ids = rng.integers(0, V, t)
        dec = KVDecoder(p, H, t_max=1024)
        for tok in ids[:-1]:
            dec.step(tok)
        cached = []
        for _ in range(args.reps):
            t0 = time.perf_counter(); dec.step(ids[-1]); cached.append(time.perf_counter() - t0)
            dec.t -= 1  # overwrite the same row next time
        full = []
        for _ in range(args.reps):
            t0 = time.perf_counter(); forward(p, ids[None, :], H, last_only=True); full.append(time.perf_counter() - t0)
        row = {"t": t, "cached_s": cached, "full_s": full}
        res["rows"].append(row)
        print(t, f"cached {np.median(cached)*1e3:.1f} ms", f"full {np.median(full)*1e3:.1f} ms", flush=True)
    json.dump(res, open(args.out, "w"), indent=1)


def cmd_heads(args):
    """Where each head of a trained model puts its attention: mean weight on
    the current and three preceding positions, mean attention entropy, and
    the share of weight on newline keys, over 256 random validation windows
    (queries at positions 4 to 64)."""
    z = np.load(args.weights)
    H = int(z["heads"])
    p = {k: z[k].astype(np.float64) for k in z.files if k not in ("heads", "chars")}
    _, val, chars = load(args.data)
    T = p["wpe"].shape[0]
    rng = np.random.default_rng(0)
    st = rng.integers(0, len(val) - T - 1, 256)
    X = np.stack([val[s:s + T] for s in st])
    _, maps = forward(p, X, H)
    nl = (X == chars.index("\n"))[:, None, :]  # (B, 1, T) newline keys
    out = []
    for l in range(maps.shape[0]):
        for h in range(H):
            A = maps[l, :, h][:, 3:, :]  # queries t >= 3
            t = np.arange(3, T)[None, :, None]
            u = np.arange(T)[None, None, :]
            local = (A * ((t - u) <= 3)).sum(-1).mean()
            ent = -(A * np.log(np.where(A > 0, A, 1))).sum(-1).mean()
            out.append({"layer": l + 1, "head": h + 1, "last4": float(local), "entropy_nats": float(ent),
                        "newline_mass": float((A * nl).sum(-1).mean()),
                        "newline_share_of_keys": float((nl * (u <= t)).sum(-1).mean() / (t + 1).mean())})
    for r in out:
        print(r)
    json.dump(out, open(args.out, "w"), indent=1)


def cmd_params(args):
    """GPT-2 parameter counts from the architecture (tied unembedding)."""
    out = {}
    for d, L in [(768, 12), (1024, 24), (1280, 36), (1600, 48)]:
        V, T = 50257, 1024
        block = (2 * d) + (3 * d * d + 3 * d) + (d * d + d) + (2 * d) + (4 * d * d + 4 * d) + (4 * d * d + d)
        total = V * d + T * d + L * block + 2 * d
        out[f"d{d}_L{L}"] = {"block": block, "embed": V * d, "pos": T * d, "total": total}
    print(json.dumps(out, indent=1))


def main():
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    sp.add_parser("gradcheck")
    t = sp.add_parser("train")
    t.add_argument("--pe", choices=["learned", "nope"], default="learned")
    t.add_argument("--mask", choices=["causal", "none"], default="causal")
    t.add_argument("--seed", type=int, default=0)
    t.add_argument("--data", default="input.txt")
    t.add_argument("--d", type=int, default=64)
    t.add_argument("--layers", type=int, default=2)
    t.add_argument("--heads", type=int, default=4)
    t.add_argument("--ctx", type=int, default=64)
    t.add_argument("--batch", type=int, default=32)
    t.add_argument("--steps", type=int, default=3000)
    t.add_argument("--lr", type=float, default=2e-3)
    t.add_argument("--warmup", type=int, default=100)
    t.add_argument("--clip", type=float, default=5.0)
    t.add_argument("--log_every", type=int, default=100)
    t.add_argument("--eval_every", type=int, default=1000)
    t.add_argument("--out", required=True)
    t.add_argument("--save", default="")
    e = sp.add_parser("export")
    e.add_argument("--weights", required=True)
    e.add_argument("--data", default="input.txt")
    e.add_argument("--outdir", default="figure")
    e.add_argument("--gen", type=int, default=10)
    e.add_argument("--show", type=int, nargs=2, default=[1, 3], help="layer and head drawn at build time (0-based)")
    e.add_argument("--prompts", nargs="*", default=["Good morrow, my lo", "First Citizen:", "To be, or not to"])
    k = sp.add_parser("kvbench")
    k.add_argument("--lengths", type=int, nargs="*", default=[16, 64, 256, 1024])
    k.add_argument("--reps", type=int, default=5)
    k.add_argument("--out", default="kvbench.json")
    hd = sp.add_parser("heads")
    hd.add_argument("--weights", required=True)
    hd.add_argument("--data", default="input.txt")
    hd.add_argument("--out", default="heads.json")
    sp.add_parser("params")
    a = ap.parse_args()
    {"gradcheck": cmd_gradcheck, "train": cmd_train, "export": cmd_export,
     "kvbench": cmd_kvbench, "heads": cmd_heads, "params": cmd_params}[a.cmd](a)


if __name__ == "__main__":
    main()
