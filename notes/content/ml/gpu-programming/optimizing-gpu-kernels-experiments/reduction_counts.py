"""Per-step warp counts for the shared-memory loops of Harris's reduction
kernels 1 to 3 ("Optimizing Parallel Reduction in CUDA", block size 128),
from warp_rules.py. Each step executes `sdata[a] += sdata[b]` in the active
threads: two shared loads and one shared store per issuing warp.

The 32-bank rule is that of compute capability 5.x and later. Harris's
timings were taken on a G80 (compute capability 1.0), which had 16 banks
serviced per half-warp; --g80 applies that rule instead.

Run: python3 reduction_counts.py [--g80]
"""
import sys

import numpy as np

from warp_rules import wavefronts

BLOCK = 128
G80 = "--g80" in sys.argv
BANKS, GROUP = (16, 16) if G80 else (32, 32)


def step_accesses(kernel, s):
    tid = np.arange(BLOCK)
    if kernel == 1:
        act = tid % (2 * s) == 0
        a, b = tid, tid + s
    elif kernel == 2:
        a = 2 * s * tid
        act = a < BLOCK
        b = a + s
    else:
        act = tid < s
        a, b = tid, tid + s
    return act, a, b


def steps(kernel):
    if kernel == 3:
        s = BLOCK // 2
        while s > 0:
            yield s
            s //= 2
    else:
        s = 1
        while s < BLOCK:
            yield s
            s *= 2


def per_warp(x):
    return x.reshape(BLOCK // 32, 32)


def per_group(x):
    return x.reshape(BLOCK // GROUP, GROUP)


def main():
    print(f"rule: {BANKS} banks per {GROUP}-thread group, block {BLOCK}")
    for kernel in (1, 2, 3):
        tot_issue = tot_lanes = tot_wave = tot_div = 0
        print(f"== kernel {kernel}")
        print("   s  warps  active  divergent  wavefronts(ld a, ld b, st a)  max-way")
        for s in steps(kernel):
            act, a, b = step_accesses(kernel, s)
            wa = per_warp(act)
            issuing = wa.any(axis=1)
            divergent = int((wa.any(axis=1) & ~wa.all(axis=1)).sum())
            ga = per_group(act)
            gi = ga.any(axis=1)  # groups (warps or half-warps) that issue
            waves = []
            for idx in (a, b, a):
                w = wavefronts(per_group(idx)[gi], ga[gi], banks=BANKS)
                waves.append(int(w.sum()))
            maxway = int(wavefronts(per_group(a)[gi], ga[gi], banks=BANKS).max())
            lanes = int(act.sum())
            print(f"{s:4d}  {int(issuing.sum()):5d}  {lanes:6d}  {divergent:9d}  {waves!s:28s}  {maxway:7d}")
            tot_issue += int(issuing.sum())
            tot_lanes += lanes
            tot_wave += sum(waves)
            tot_div += divergent
        print(f"  total: warp-steps={tot_issue} active-lane-steps={tot_lanes} "
              f"lane-utilization={tot_lanes / (32 * tot_issue):.3f} divergent-warp-steps={tot_div} "
              f"shared-wavefronts={tot_wave}")


if __name__ == "__main__":
    main()
