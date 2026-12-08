"""Times the triple-loop matrix product against np.dot for n = 200.

Usage (two pinned cores, two BLAS threads):
  OPENBLAS_NUM_THREADS=2 taskset -c 2,3 python3 matmul_timing.py --out matmul.json
"""

import argparse
import json
import platform
import time

import numpy as np


def multiply_bad(A, B):
    C = np.zeros((A.shape[0], B.shape[1]))
    for i in range(A.shape[0]):
        for j in range(B.shape[1]):
            for k in range(A.shape[1]):
                C[i, j] += A[i, k] * B[k, j]
    return C


def multiply_good(A, B):
    return np.dot(A, B)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=200)
    ap.add_argument("--runs", type=int, default=5)
    ap.add_argument("--inner", type=int, default=200)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    rng = np.random.default_rng(0)
    A = rng.random((a.n, a.n))
    B = rng.random((a.n, a.n))
    assert np.allclose(multiply_bad(A, B), multiply_good(A, B))
    for _ in range(20):
        multiply_good(A, B)
    loop, blas = [], []
    for _ in range(a.runs):
        t = time.perf_counter()
        multiply_bad(A, B)
        loop.append(time.perf_counter() - t)
        t = time.perf_counter()
        for _ in range(a.inner):
            multiply_good(A, B)
        blas.append((time.perf_counter() - t) / a.inner)
    cfg = np.show_config(mode="dicts")
    blas_info = cfg.get("Build Dependencies", {}).get("blas", {})
    out = {
        "n": a.n,
        "loop_s": loop,
        "dot_s": blas,
        "env": {"python": platform.python_version(), "numpy": np.__version__, "blas": blas_info.get("name"), "blas_version": blas_info.get("version")},
    }
    with open(a.out, "w") as f:
        json.dump(out, f, indent=1)
    print("loop median", sorted(loop)[len(loop) // 2], "dot median", sorted(blas)[len(blas) // 2])


if __name__ == "__main__":
    main()
