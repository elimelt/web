"""Time one decode iteration of a small Llama-shaped transformer in NumPy.

The model has 24 layers, hidden size 1024, 16 query heads of 64 dimensions
sharing one key-value head (multi-query attention), a SwiGLU feed-forward of
width 2816 and a 32,000-token vocabulary tied to the embedding: 294M FP32
parameters, 1.18 GB, more than twice the 504 MiB L3 cache, so every iteration streams
most of the weights from DRAM. Weights are random; timing does not depend on them.

One decode iteration takes one token per request for a batch of B requests,
each with c tokens already cached, appends one key and value per layer, runs
attention over c + 1 positions and returns the next token of each request.

Weight products run on one of two backends: OpenBLAS through NumPy, or
skinny.c, a kernel for few rows that reads each weight once. Every batch size
of the dense sweep is timed with both; the attention sweep, whose extra work is
the same NumPy code on either backend, is timed with OpenBLAS.

Usage:
  OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 OMP_WAIT_POLICY=PASSIVE \
    taskset -c 2,3 python3 decode_bench.py RUN_ID OUT.json libskinny.so

Two thread pools must not compete for the two cores. In pilot runs, OpenMP's
default spin-waiting, and then OpenBLAS's own spinning threads, made the
attention products about twice as slow under the skinny backend as under
OpenBLAS. So OpenMP waits passively, OMP_PROC_BIND is left unset (it pinned
the Python thread to one core), and OpenBLAS runs one thread (threadpoolctl)
while skinny.c owns the cores.

Each run first checks that the two backends agree, then sweeps every
configuration once, in a shuffled order, and records the median of 9 timed
iterations after 3 warm-up iterations.
"""

import json
import os
import platform
import random
import sys
import time

import ctypes

import numpy as np
from threadpoolctl import threadpool_info, threadpool_limits

D, L, H, DH, KVH, FF, VOCAB = 1024, 24, 16, 64, 1, 2816, 32000
POOL_TOKENS = 49_152  # KV pool: 24 layers x 49,152 tokens x 64 x 4 B x 2 = 604 MB
WARM, TIMED = 3, 9

# Dense sweep: batch sizes from 1 to 64 with a short context.
DENSE = [(b, 64) for b in list(range(1, 17)) + list(range(18, 33, 2)) + list(range(36, 65, 4))]
# Attention sweep: total cached tokens B*(c+1) up to the pool size.
ATTN = [
    (1, 1024), (1, 4096), (1, 16384), (1, 32768),
    (4, 1024), (4, 4096), (4, 8192),
    (16, 512), (16, 1024), (16, 2048),
    (32, 512), (32, 1024),
    (48, 512), (48, 960),
    (64, 256), (64, 512), (64, 736),
]


HERE = os.path.dirname(os.path.abspath(__file__))
_lib = None


def skinny_lib(path):
    global _lib
    _lib = ctypes.CDLL(path)
    f = _lib.skinny
    f.argtypes = [ctypes.c_void_p] * 3 + [ctypes.c_long] * 3
    f.restype = None


def lin(x, wt, backend):
    """x (M, K) times the weight whose transpose wt (N, K) is stored."""
    if backend == "blas":
        return x @ wt.T
    x = np.ascontiguousarray(x)
    y = np.empty((x.shape[0], wt.shape[0]), np.float32)
    _lib.skinny(x.ctypes.data, wt.ctypes.data, y.ctypes.data, x.shape[0], wt.shape[1], wt.shape[0])
    return y


def make_model(rng):
    """Weights are stored transposed, (out, in), one row per output feature."""
    def w(*shape):
        return (rng.standard_normal(shape, dtype=np.float32) * 0.02)
    layers = []
    for _ in range(L):
        layers.append(dict(
            n1=np.ones(D, np.float32), n2=np.ones(D, np.float32),
            wq=w(H * DH, D), wk=w(KVH * DH, D), wv=w(KVH * DH, D), wo=w(D, H * DH),
            w1=w(FF, D), w3=w(FF, D), w2=w(D, FF),
        ))
    # The embedding (VOCAB, D) doubles as the output projection's stored transpose.
    return dict(layers=layers, emb=w(VOCAB, D), nf=np.ones(D, np.float32))


def rmsnorm(x, g):
    return x * (1.0 / np.sqrt((x * x).mean(-1, keepdims=True) + 1e-5)) * g


def decode_step(m, tokens, kpool, vpool, b, c, be):
    """One iteration: B tokens in, B next tokens out. Writes position c.

    be is the matrix-multiplication backend for the weight products."""
    x = m["emb"][tokens]                                   # (B, D)
    scale = np.float32(1.0 / np.sqrt(DH))
    for li, ly in enumerate(m["layers"]):
        kc = kpool[li, : b * (c + 1)].reshape(b, c + 1, DH)
        vc = vpool[li, : b * (c + 1)].reshape(b, c + 1, DH)
        h = rmsnorm(x, ly["n1"])
        q = (lin(h, ly["wq"], be)).reshape(b, H, DH)
        kc[:, c] = lin(h, ly["wk"], be)
        vc[:, c] = lin(h, ly["wv"], be)
        s = np.matmul(q, kc.transpose(0, 2, 1)) * scale    # (B, H, c+1)
        s -= s.max(-1, keepdims=True)
        np.exp(s, out=s)
        s /= s.sum(-1, keepdims=True)
        a = np.matmul(s, vc).reshape(b, H * DH)            # (B, D)
        x = x + lin(a, ly["wo"], be)
        h = rmsnorm(x, ly["n2"])
        g = lin(h, ly["w1"], be)
        g *= 1.0 / (1.0 + np.exp(-g))                      # SiLU
        g *= lin(h, ly["w3"], be)
        x = x + lin(g, ly["w2"], be)
    logits = lin(rmsnorm(x, m["nf"]), m["emb"], be)              # (B, VOCAB)
    return logits.argmax(-1)


def time_config(m, kpool, vpool, b, c, be, rng):
    if be == "skinny":
        with threadpool_limits(limits=1, user_api="blas"):
            return _time_config(m, kpool, vpool, b, c, be, rng)
    return _time_config(m, kpool, vpool, b, c, be, rng)


def _time_config(m, kpool, vpool, b, c, be, rng):
    tokens = rng.integers(0, VOCAB, size=b)
    times = []
    for i in range(WARM + TIMED):
        t0 = time.perf_counter()
        tokens = decode_step(m, tokens, kpool, vpool, b, c, be)
        dt = time.perf_counter() - t0
        if i >= WARM:
            times.append(dt)
    return float(np.median(times)), float(min(times)), float(max(times))


def check(m, kpool, vpool):
    """Both backends must give the same logits' argmax and close hidden states."""
    rng = np.random.default_rng(1)
    for b in (1, 3, 8, 33):
        x = rng.standard_normal((b, D), dtype=np.float32)
        for wt in (m["layers"][0]["wq"], m["layers"][0]["wk"], m["layers"][0]["w2"], m["emb"]):
            xi = x if wt.shape[1] == D else rng.standard_normal((b, wt.shape[1]), dtype=np.float32)
            ref = xi.astype(np.float64) @ wt.T.astype(np.float64)
            for be in ("blas", "skinny"):
                err = np.abs(lin(xi, wt, be) - ref).max() / np.abs(ref).max()
                assert err < 1e-5, (b, wt.shape, be, err)
        t = rng.integers(0, VOCAB, size=b)
        a = decode_step(m, t, kpool, vpool, b, 64, "blas")
        s = decode_step(m, t, kpool, vpool, b, 64, "skinny")
        assert (a == s).all(), (b, a, s)
    print("check passed: skinny and BLAS agree", flush=True)


def main():
    run_id, out, lib = sys.argv[1], sys.argv[2], sys.argv[3]
    skinny_lib(lib)
    rng = np.random.default_rng(int(run_id))
    m = make_model(rng)
    nparams = sum(v.size for ly in m["layers"] for v in ly.values()) + m["emb"].size + m["nf"].size
    kpool = (rng.standard_normal((L, POOL_TOKENS, DH), dtype=np.float32))
    vpool = (rng.standard_normal((L, POOL_TOKENS, DH), dtype=np.float32))
    check(m, kpool, vpool)
    configs = [(be, "dense", b, c) for b, c in DENSE for be in ("blas", "skinny")]
    configs += [("blas", "attn", b, c) for b, c in ATTN]
    random.Random(int(run_id)).shuffle(configs)
    rows = []
    t_start = time.time()
    for be, kind, b, c in configs:
        assert b * (c + 1) <= POOL_TOKENS
        med, lo, hi = time_config(m, kpool, vpool, b, c, be, rng)
        rows.append(dict(backend=be, kind=kind, batch=b, context=c, median_s=med, min_s=lo, max_s=hi))
    rows.sort(key=lambda r: (r["backend"], r["kind"], r["batch"], r["context"]))
    meta = dict(
        run=int(run_id), params=int(nparams), weight_bytes=int(nparams * 4),
        kv_bytes_per_token=2 * L * KVH * DH * 4,
        numpy=np.__version__, python=platform.python_version(),
        blas_threads=os.environ.get("OPENBLAS_NUM_THREADS"),
        omp_threads=os.environ.get("OMP_NUM_THREADS"),
        affinity=sorted(os.sched_getaffinity(0)), omp_wait=os.environ.get("OMP_WAIT_POLICY"),
        blas_pools=[dict(api=p["internal_api"], version=p.get("version"), threads=p["num_threads"]) for p in threadpool_info()], wall_s=round(time.time() - t_start, 1),
        warmup=WARM, timed=TIMED,
    )
    with open(out, "w") as f:
        json.dump(dict(meta=meta, rows=rows), f, indent=1)


if __name__ == "__main__":
    main()
