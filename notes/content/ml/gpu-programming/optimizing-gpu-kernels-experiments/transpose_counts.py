"""Counts the global-memory sectors and shared-memory wavefronts of the four
CUDA transpose kernels in notes/content/ml/gpu-programming/
how-to-write-a-fast-kernel.md, by enumerating every warp instruction of the
launch and applying warp_rules.py. No GPU is involved: these are the
counts the documented rules predict, which Nsight Compute reports as
l1tex__t_sectors_pipe_lsu_mem_global_op_{ld,st}.sum and
l1tex__data_pipe_lsu_wavefronts_mem_shared_op_{ld,st}.sum.

Run: taskset -c 0,1 nice -n 10 python3 transpose_counts.py 8192
"""
import sys
import time

import numpy as np

from warp_rules import ideal_sectors, sectors, wavefronts

N = int(sys.argv[1]) if len(sys.argv) > 1 else 8192
LANE = np.arange(32, dtype=np.int64)


class Tally:
    def __init__(self):
        self.req = {}
        self.units = {}
        self.ideal = {}

    def glob(self, name, addr, active):
        s = sectors(addr, active)
        self._add(name, len(s), int(s.sum()), int(ideal_sectors(active).sum()))

    def shared(self, name, words, active):
        w = wavefronts(words, active)
        self._add(name, len(w), int(w.sum()), len(w))

    def _add(self, name, req, units, ideal):
        self.req[name] = self.req.get(name, 0) + req
        self.units[name] = self.units.get(name, 0) + units
        self.ideal[name] = self.ideal.get(name, 0) + ideal


def v1(t):
    # transpose<<<num_rows, 1024>>>: block = row, thread t owns columns 8t..8t+7
    per = N // 1024
    chunk = max(1, 2**21 // (32 * per * 32))
    for r0 in range(0, N, chunk):
        row = np.arange(r0, min(N, r0 + chunk), dtype=np.int64)[:, None, None, None]
        warp = np.arange(32, dtype=np.int64)[None, :, None, None]
        k = np.arange(per, dtype=np.int64)[None, None, :, None]
        tid = warp * 32 + LANE[None, None, None, :]
        col = tid * per + k
        shape = np.broadcast_shapes(row.shape, col.shape)
        col = np.broadcast_to(col, shape).reshape(-1, 32)
        rr = np.broadcast_to(row, shape).reshape(-1, 32)
        act = col < N
        t.glob("load", (rr * N + col) * 4, act)
        t.glob("store", (col * N + rr) * 4, act)


def v2(t):
    # transpose_rows, block (32, 8), grid (N/32, N/8); warp = threadIdx.y
    chunk = max(1, 2**21 // (N // 32 * 8 * 32))
    for b0 in range(0, N // 8, chunk):
        by = np.arange(b0, min(N // 8, b0 + chunk), dtype=np.int64)[:, None, None, None]
        bx = np.arange(N // 32, dtype=np.int64)[None, :, None, None]
        ty = np.arange(8, dtype=np.int64)[None, None, :, None]
        col = bx * 32 + LANE
        row = by * 8 + ty
        shape = np.broadcast_shapes(col.shape, row.shape)
        col = np.broadcast_to(col, shape).reshape(-1, 32)
        row = np.broadcast_to(row, shape).reshape(-1, 32)
        act = (row < N) & (col < N)
        t.glob("load", (row * N + col) * 4, act)
        t.glob("store", (col * N + row) * 4, act)


def tiled(t, pitch):
    # transpose_tiled, block (32, 8), grid (N/32, N/32), tile[32][pitch]
    nb = -(-N // 32)
    chunk = max(1, 2**21 // (nb * 8 * 4 * 32))
    for b0 in range(0, nb, chunk):
        by = np.arange(b0, min(nb, b0 + chunk), dtype=np.int64)[:, None, None, None, None]
        bx = np.arange(nb, dtype=np.int64)[None, :, None, None, None]
        ty = np.arange(8, dtype=np.int64)[None, None, :, None, None]
        j = np.arange(0, 32, 8, dtype=np.int64)[None, None, None, :, None]
        tx = LANE[None, None, None, None, :]
        shape = np.broadcast_shapes(by.shape, bx.shape, ty.shape, j.shape, tx.shape)
        f = lambda a: np.broadcast_to(a, shape).reshape(-1, 32)
        x, y = f(bx * 32 + tx), f(by * 32 + ty + j)
        act = (x < N) & (y < N)
        t.glob("load", (y * N + x) * 4, act)
        t.shared("smem store", f((ty + j) * pitch + tx), act)
        x, y = f(by * 32 + tx), f(bx * 32 + ty + j)
        act = (x < N) & (y < N)
        t.shared("smem load", f(tx * pitch + ty + j), act)
        t.glob("store", (y * N + x) * 4, act)


def report(name, t):
    print(f"== {name} (N={N})")
    excess = 0
    total = 0
    for k in t.req:
        req, units, ideal = t.req[k], t.units[k], t.ideal[k]
        unit = "wavefronts" if k.startswith("smem") else "sectors"
        print(f"  {k:10s} requests={req:>10,d} {unit}={units:>12,d} ideal={ideal:>12,d} per_request={units / req:.3f}")
        if unit == "sectors":
            excess += units - ideal
            total += units
    print(f"  global sectors total={total:,d} excess={excess:,d} excess_share={excess / total:.4f}")


if __name__ == "__main__":
    for name, fn in [("V1 row-wise", v1), ("V2 coalesced reads", v2),
                     ("V3 tiled, pitch 32", lambda t: tiled(t, 32)),
                     ("V4 tiled, pitch 33", lambda t: tiled(t, 33))]:
        if name.startswith("V1") and N % 1024:
            continue
        t0 = time.time()
        t = Tally()
        fn(t)
        report(name, t)
        print(f"  ({time.time() - t0:.1f} s)")
