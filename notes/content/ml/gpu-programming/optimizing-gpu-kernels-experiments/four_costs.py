"""What each of four resources alone would need, on an H100 SXM, for the five
kernels of the note's figure and for the changes a reader can try.

  hbm       bytes to and from HBM / 3.35 TB/s
  shared    passes over shared memory / (132 SMs, one pass a clock each)
  issue     instructions issued by warps / (132 SMs x 4 schedulers, one a clock
            each), or for matrix products FLOP / the Tensor Cores' peak
  launch    0.9 us per kernel: NVIDIA's V100 took 3.8 us per kernel launched
            back to back, of which the kernel ran 2.9

These are floors worked out from counts. Nothing was run: there was no GPU.
Run after compiled_counts.py:  python3 four_costs.py   (needs NumPy)
"""
import json
from math import ceil
from pathlib import Path

import numpy as np

from reduction_counts import step_accesses, steps
from warp_rules import wavefronts

HERE = Path(__file__).resolve().parent
FIGURE = HERE.parents[3] / "src/figures/ml/gpu-programming/optimizing-gpu-kernels/four-costs"
COMPILED = json.loads((HERE / "results/compiled_counts.json").read_text())

HBM = 3.35e12          # bytes/s
SMS = 132
CLOCK = 1.98e9         # Hz, from 67 TFLOP/s = 132 SMs x 128 lanes x 2 FLOP x clock
TENSOR = 989e12        # FLOP/s, dense BF16; twice that in FP8
LAUNCH, REPLAY = 0.9, 0.5  # us per kernel: launched back to back, and in a CUDA graph
PASS = 128             # bytes: 32 banks x 4


def us(hbm=0, passes=0, warp_instr=0, flop=0, launches=0, tensor=TENSOR, launch=LAUNCH, hbm_rate=HBM):
    return {
        "hbm": hbm / hbm_rate * 1e6,
        "shared": passes / (SMS * CLOCK) * 1e6,
        "issue": warp_instr / (SMS * 4 * CLOCK) * 1e6 + flop / tensor * 1e6,
        "launch": launches * launch,
    }


# ---- Transpose of 8,192 x 8,192 floats.

N = 8192


def tiled_passes(tile, pitch):
    """Shared-memory passes: the row stores and the column loads of every tile."""
    lanes = np.arange(32)
    full = np.ones((1, 32), dtype=bool)
    warps = (N // tile) ** 2 * tile * (tile // 32)
    row = int(wavefronts(lanes[None], full)[0])
    column = int(wavefronts((lanes * pitch)[None], full)[0])
    return warps * (row + column)


def transpose(name, sectors, passes, warps):
    c = COMPILED[name]
    return us(sectors * 32, passes, warps * c["first_warp"], launches=1)


two_way = 2 * N * N * 4 // 32  # every sector once in, once out
TRANSPOSE = {
    "as": transpose("transpose_tiled", two_way, tiled_passes(32, 32), (N // 32) ** 2 * 8),
    "pad": transpose("transpose_tiled_padded", two_way, tiled_passes(32, 33), (N // 32) ** 2 * 8),
    "big": transpose("transpose_tiled_64", two_way, tiled_passes(64, 64), (N // 64) ** 2 * 16),
    "none": transpose("transpose_rows", two_way // 2 + N * N, 0, N * N // 32),
}

# ---- Sum of 2^22 integers in blocks of 128 threads, all levels of the tree.


def loop_passes(kernel, wide_first_load=False):
    """Passes of the shared-memory loop for one block of 128 threads."""
    total = 0
    for i, s in enumerate(steps(kernel)):
        active, a, b = step_accesses(kernel, s)
        act = active.reshape(4, 32)
        for idx in (a, b, a):
            total += int(wavefronts(idx.reshape(4, 32), act).sum())
        if i == 0 and wide_first_load:
            # The compiler merged the two loads of neighbours into one 64-bit load:
            # each warp's 64 words are consecutive, so half the passes of two loads.
            total -= int(wavefronts(a.reshape(4, 32), act).sum())
    return total


def reduction(name, kernel, per_block=128, wide=False):
    c = COMPILED[name]
    passes = loop_passes(kernel, wide) + 4 + 1  # and the first stores and the last load
    n, hbm, blocks, launches = 2**22, 0, 0, 0
    while n > 1:
        b = ceil(n / per_block)
        hbm += 4 * (n + b)
        blocks, launches, n = blocks + b, launches + 1, b
    return us(hbm, blocks * passes, blocks * (3 * c["warp"] + c["first_warp"]), launches=launches)


REDUCTION = {
    "as": reduction("reduce1", 1),
    "index": reduction("reduce2", 2),
    "halve": reduction("reduce3", 3),
    "fixed": reduction("reduce1_fixed", 1),
    "sum32": reduction("reduce1_sum32", 1, per_block=128 * 32),
}
FIXED = {k: reduction(f"reduce{k}_fixed", k, wide=k == 2) for k in (1, 2, 3)}

# ---- Product of two 4,096 x 4,096 matrices in BF16 on the Tensor Cores.

M = 4096


def product(tm, tn, passes_per_macs, size=2, tensor=TENSOR):
    """passes_per_macs: (passes to read the operands of one unit, its multiply-adds)."""
    strips = (tm + tn) / (tm * tn) * M**3 * size
    p, macs = passes_per_macs
    return us(strips + M * M * size, M**3 / macs * p, flop=2 * M**3, tensor=tensor, launches=1)


# mma on 16 x 16 x 16: a 16 x 16 piece of A and one of B, 512 bytes each.
MMA = (2 * 16 * 16 * 2 / PASS, 16**3)
# wgmma m64n128k16: 64 x 16 of A and 16 x 128 of B, from shared memory.
WGMMA = ((64 * 16 + 16 * 128) * 2 / PASS, 64 * 128 * 16)
PRODUCT = {
    "as": product(16, 16, MMA),
    "tile": product(128, 128, WGMMA),
    "tensor": product(16, 16, MMA, tensor=2 * TENSOR),
    # 132 blocks in step, as one tile of 11 x 12 blocks: the ideal, not a kernel.
    "share": product(11 * 128, 12 * 128, WGMMA),
}

# ---- Residual add, then RMSNorm, on rows of 4,096 in BF16, one block of 256 threads a row.

D = 4096


def norm_passes():
    """Store 256 partial sums, add them up by halving, and let 8 warps read the result."""
    total, s = 8, 128
    while s:
        total, s = total + 3 * ceil(s / 32), s // 2
    return total + 8


def residual_norm(rows, joined, launch=LAUNCH):
    # Apart: a, b -> h, then h, g -> out. Joined: a, b, g -> h, out. The stream h is needed later.
    row = D * 2
    names = ["residual_rmsnorm"] if joined else ["residual", "rmsnorm"]
    return us(
        (4 if joined else 5) * row * rows + row,
        norm_passes() * rows,
        8 * rows * sum(COMPILED[n]["warp"] for n in names),
        launches=len(names),
        launch=launch,
    )


RESIDUAL = {
    "as": residual_norm(64, False),
    "join": residual_norm(64, True),
    "graph": residual_norm(64, False, REPLAY),
    "rows": residual_norm(4096, False),
    "rowsjoin": residual_norm(4096, True),
}

# ---- One Llama 2 7B layer writing one token, 1,024 tokens in the cache, BF16.
# Elements read and written by each of the 11 operators, by hand; the figure
# with the seams tests its own tally against the same numbers (make_seams.py).

from make_seams import common, ops  # noqa: E402


def decode(batch=1, fused=False, weight_bytes=2, launch=LAUNCH):
    table = ops("decode", batch, 1024)
    flop = sum(o[0] for o in table.values())
    if fused:
        kernels = common("decode", batch, 1024)
        elements, count = sum(k[1] for k in kernels), len(kernels)
    else:
        elements, count = sum(o[1] + o[2] for o in table.values()), len(table)
    weights = 4 * D * D + 3 * D * 11008
    data = (elements - weights) * 2 + weights * weight_bytes
    t = us(data, data / PASS, flop=flop, launches=count, launch=launch)
    return {k: v / batch for k, v in t.items()}


DECODE = {
    "as": decode(),
    "fuse": decode(fused=True),
    "int8": decode(weight_bytes=1),
    "graph": decode(launch=REPLAY),
    "batch": decode(batch=16),
}

CASES = {"transpose": TRANSPOSE, "reduction": REDUCTION, "product": PRODUCT, "residual": RESIDUAL, "decode": DECODE}


def main():
    out = {c: {k: {r: float(f"{t:.4g}") for r, t in v.items()} for k, v in rows.items()} for c, rows in CASES.items()}
    (FIGURE / "data.json").write_text(json.dumps(out, indent=1) + "\n")
    print("microseconds that each resource alone would need")
    for case, rows in [*CASES.items(), ("reductions 1 to 3, block size fixed", FIXED)]:
        print(f"== {case}")
        for k, v in rows.items():
            print(f"  {k!s:9s}" + "".join(f"{r} {t:10.4g}   " for r, t in v.items()))
    print("== tiles of a 4,096 x 4,096 product: T, HBM us, Tensor Core us")
    for T in (1, 16, 32, 64, 128, 256, 512, 590, 1024):
        t = product(T, T, WGMMA)
        print(f"  {T:5d} {t['hbm']:10.1f} {t['issue']:8.1f}   FP32 sums of a tile {T * T * 4 / 1e3:9.1f} kB")
    print("== passes of the loop, blocks of 128:", [loop_passes(k) for k in (1, 2, 3)], "kernel 2 with a 64-bit load:", loop_passes(2, True))


if __name__ == "__main__":
    main()
