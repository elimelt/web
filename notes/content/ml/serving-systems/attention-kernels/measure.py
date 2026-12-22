"""Attention logits and values from a real model, and what the online-softmax
merge does to them.

Runs the released T5 v1.1 LM-adapted base checkpoint (12 decoder layers x 12
heads, head dim 64; the NumPy forward pass in ../quantization/t5.py) on Go
blog text, captures every decoder self-attention row, and measures:

  1. logit ranges, and how often a softmax without max subtraction would
     overflow FP16 or FP32;
  2. the error of tiled (online-softmax) attention and of split-KV attention
     merged by log-sum-exp, against a float64 reference, in FP32 and with
     FP16/BF16 operands, compared with untiled attention in the same precision;
  3. how often the running max rises while K/V blocks stream in position
     order, and how many of those rescales FlashAttention-4's threshold skips;
  4. writes figure.json: real rows (logits + FP16 values) for the figure.

Run from notes/ (about two minutes on four cores):

    python3 content/ml/serving-systems/attention-kernels/measure.py \
        CKPT.npz SPM.model TEXT_DIR

CKPT.npz comes from ../quantization/convert.py on
gs://t5-data/pretrained_models/t5.1.1.lm100k.base, SPM.model is
gs://t5-data/vocabs/cc_all.32000/sentencepiece.model, and TEXT_DIR is the
output of ../quantization/prep_text.py.
"""
from __future__ import annotations

import base64
import hashlib
import json
import math
import platform
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "quantization"))
import t5  # noqa: E402

PREFIX, TARGET = 64, 512
N_WINDOWS = 8
BLOCK = 64                     # K/V block for the streaming pass
SPLITS = (1, 2, 4, 8, 16)
TAU = 8 * math.log(2)          # FA-4: rescale only when the max rises by > log2(256) = 8 in base 2
FIG_KEYS = 256                 # keys per row stored for the figure


def bf16(x):
    """Round float32 to bfloat16 (round to nearest even), returned as float32."""
    b = np.ascontiguousarray(x, dtype=np.float32).view(np.uint32)
    r = ((b + 0x7FFF + ((b >> 16) & 1)) & 0xFFFF0000).astype(np.uint32)
    return r.view(np.float32)


def cast(x, dt):
    if dt == "fp32":
        return x.astype(np.float32)
    if dt == "fp16":
        return x.astype(np.float16).astype(np.float32)
    return bf16(x.astype(np.float32))


def exact(s, v):
    s = s.astype(np.float64)
    p = np.exp(s - s.max())
    return (p @ v.astype(np.float64)) / p.sum()


def untiled(s, v, dt):
    """Standard attention as a kernel would run it: scores in fp32, softmax in
    fp32, P cast to the operand type, P @ V accumulated in fp32."""
    s = s.astype(np.float32)
    p = np.exp(s - s.max())
    p = p / p.sum()
    return cast(p, dt) @ cast(v, dt)


def chunk_state(s, v, dt, block):
    """One worker's pass over a contiguous K/V range with online softmax.
    Returns (o_unnormalized, m, l): FA-2 order, divide once at the end."""
    m, l = -np.inf, 0.0
    o = np.zeros(v.shape[1], dtype=np.float32)
    vv = cast(v, dt)
    for j in range(0, len(s), block):
        sj = s[j:j + block].astype(np.float32)
        m_new = max(m, float(sj.max()))
        a = np.float32(math.exp(m - m_new)) if m != -np.inf else np.float32(0.0)
        p = np.exp(sj - m_new).astype(np.float32)
        l = a * l + float(p.sum())
        o = a * o + cast(p, dt) @ vv[j:j + block]
        m = m_new
    return o, np.float32(m), np.float32(l)


def merge(states):
    """Combine partial states over disjoint key ranges (the log-sum-exp merge)."""
    m = max(st[1] for st in states)
    o = np.zeros_like(states[0][0])
    l = np.float32(0.0)
    for oi, mi, li in states:
        w = np.float32(math.exp(mi - m))
        o = o + w * oi
        l = l + w * li
    return o / l


def split_kv(s, v, dt, splits, block=BLOCK):
    n = len(s)
    edges = np.linspace(0, n, splits + 1).round().astype(int)
    return merge([chunk_state(s[a:b], v[a:b], dt, block) for a, b in zip(edges[:-1], edges[1:]) if b > a])


def rel_err(o, ref):
    return float(np.linalg.norm(o - ref) / np.linalg.norm(ref))


def rescale_counts(s, block, tau):
    """Number of block steps after the first where the running max rises,
    and how many of those rises exceed tau (the rescales FA-4 still does)."""
    m = float(s[:block].max())
    rises = needed = 0
    stale = m
    for j in range(block, len(s), block):
        bm = float(s[j:j + block].max())
        if bm > m:
            rises += 1
            m = bm
        if bm - stale > tau:
            needed += 1
            stale = bm
    return rises, needed, max(0, (len(s) - 1) // block)


def windows(sp, text_dir):
    go = json.load(open(Path(text_dir) / "goblog.json"))
    # Deterministic choice: posts ranked by SHA-256 of their name, first N long enough.
    go.sort(key=lambda d: hashlib.sha256(d["name"].encode()).hexdigest())
    out = []
    for d in go:
        ids = sp.encode(d["text"].replace("\n", " "))
        if len(ids) >= PREFIX + TARGET:
            out.append((d["name"], ids[:PREFIX + TARGET]))
        if len(out) == N_WINDOWS:
            break
    return out


def capture(model, ids):
    """Teacher-forced decoder run; returns per-layer (logits [H,T,T], v [H,T,dh])."""
    caps = []
    orig = model._attn

    def hook(prefix, x_q, x_kv, bias, mask):
        if ".attn" in prefix and prefix.startswith("dec."):
            B, Tq, _ = x_q.shape
            H = model.heads
            q = model.linear(prefix + ".q", x_q).reshape(B, Tq, H, -1).transpose(0, 2, 1, 3)
            k = model.linear(prefix + ".k", x_kv).reshape(B, Tq, H, -1).transpose(0, 2, 1, 3)
            v = model.linear(prefix + ".v", x_kv).reshape(B, Tq, H, -1).transpose(0, 2, 1, 3)
            caps.append(((q @ k.transpose(0, 1, 3, 2) + bias)[0], v[0]))
        return orig(prefix, x_q, x_kv, bias, mask)

    model._attn = hook
    try:
        inp = np.asarray([ids[:PREFIX] + [1]], dtype=np.int64)
        tgt = np.asarray([ids[PREFIX:]], dtype=np.int64)
        dec_in = np.concatenate([np.zeros((1, 1), dtype=np.int64), tgt[:, :-1]], axis=1)
        model.decode(model.encode(inp), dec_in)
    finally:
        model._attn = orig
    return caps


def main(ckpt, spm_path, text_dir):
    import sentencepiece as spm
    sp = spm.SentencePieceProcessor(model_file=spm_path)
    model = t5.Model(ckpt)
    wins = windows(sp, text_dir)
    res = {"windows": [w[0] for w in wins], "prefix": PREFIX, "target": TARGET, "block": BLOCK, "tau_nat": TAU}

    row_max, row_range = [], []
    err = {dt: {"untiled": [], **{f"split{S}": [] for S in SPLITS}} for dt in ("fp32", "fp16", "bf16")}
    rises = needed = steps = 0
    rises_rev = needed_rev = 0
    rises_last = needed_last = steps_last = 0
    rises_last_rev = needed_last_rev = 0
    argmax_first_block = argmax_last_block = 0
    fig_rows = []
    for wi, (name, ids) in enumerate(wins):
        caps = capture(model, ids)
        for L, (S, V) in enumerate(caps):
            H, T, _ = S.shape
            for h in range(H):
                for t in range(T):
                    s = S[h, t, : t + 1]
                    row_max.append(float(s.max()))
                    row_range.append(float(s.max() - s.min()))
                    if t + 1 > BLOCK:
                        r, n, k = rescale_counts(s, BLOCK, TAU)
                        rises += r; needed += n; steps += k
                        r, n, _ = rescale_counts(s[::-1], BLOCK, TAU)
                        rises_rev += r; needed_rev += n
                        a = int(s.argmax())
                        argmax_first_block += a < BLOCK
                        argmax_last_block += a >= t + 1 - BLOCK
                # the decode-step row: the last query over all T keys
                s, v = S[h, T - 1], V[h]
                r, n, k = rescale_counts(s, BLOCK, TAU)
                rises_last += r; needed_last += n; steps_last += k
                r, n, _ = rescale_counts(s[::-1], BLOCK, TAU)
                rises_last_rev += r; needed_last_rev += n
                ref = exact(s, v)
                for dt in err:
                    err[dt]["untiled"].append(rel_err(untiled(s, v, dt), ref))
                    for Sp in SPLITS:
                        err[dt][f"split{Sp}"].append(rel_err(split_kv(s, v, dt, Sp), ref))
                if wi == 0:
                    s2, v2 = S[h, FIG_KEYS - 1, :FIG_KEYS], V[h, :FIG_KEYS]
                    fig_rows.append((L, h, s2, v2, rescale_counts(s2, 32, TAU)[0]))
        print(f"window {wi + 1}/{len(wins)} {name}", flush=True)

    rm = np.asarray(row_max)
    rr = np.asarray(row_range)
    res["rows"] = len(rm)
    res["row_max"] = {"p50": float(np.median(rm)), "p99": float(np.percentile(rm, 99)), "max": float(rm.max())}
    res["row_range"] = {"p50": float(np.median(rr)), "p99": float(np.percentile(rr, 99)), "max": float(rr.max())}
    res["naive_overflow_fp16"] = float((rm > math.log(65504)).mean())
    res["naive_overflow_fp32"] = float((rm > math.log(3.4028235e38)).mean())
    res["rescale_all_rows"] = {"block_steps": steps, "max_rises": rises, "rises_over_tau": needed,
                               "reverse_max_rises": rises_rev, "reverse_rises_over_tau": needed_rev,
                               "argmax_in_first_block": argmax_first_block, "argmax_in_last_block": argmax_last_block}
    res["rescale_last_row"] = {"block_steps": steps_last, "max_rises": rises_last, "rises_over_tau": needed_last,
                               "reverse_max_rises": rises_last_rev, "reverse_rises_over_tau": needed_last_rev}
    res["error"] = {dt: {k: {"median": float(np.median(v)), "p99": float(np.percentile(v, 99)), "max": float(np.max(v))}
                         for k, v in d.items()} for dt, d in err.items()}

    # Figure rows: the head with the most max rises in 32-key blocks, and a typical one.
    fig_rows.sort(key=lambda r: r[4])
    pick = {"late-max": fig_rows[-1], "typical": fig_rows[len(fig_rows) // 2]}
    fig = {}
    for key, (L, h, s, v, nr) in pick.items():
        v16 = v.astype(np.float16)
        fig[key] = {
            "layer": L, "head": h, "keys": int(len(s)), "rises32": int(nr),
            "logits": [round(float(x), 4) for x in s],
            "v_f16_b64": base64.b64encode(v16.astype("<f2").tobytes()).decode(),
            "dh": int(v.shape[1]),
            # reference from exactly the stored data, for the figure's test
            "ref": [float(x) for x in exact(np.asarray([round(float(x), 4) for x in s]), v16.astype(np.float32))],
        }
    res["env"] = {"python": platform.python_version(), "numpy": np.__version__, "machine": platform.machine(), "processor": platform.processor()}
    (HERE / "results.json").write_text(json.dumps(res, indent=1))
    (HERE / "figure.json").write_text(json.dumps(fig, separators=(",", ":")))
    print(json.dumps({k: res[k] for k in res if k not in ("env",)}, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:])
