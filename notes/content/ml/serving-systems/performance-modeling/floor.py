"""The least time a kernel or a serving step can take. Every computed number
in performance-modeling.mdx and roofline-reference.md comes from here.

    python3 floor.py > floors.json
    python3 test_floor.py
"""
import json
from pathlib import Path


def floor(flops, moved, peak, bandwidth):
    return max(flops / peak, moved / bandwidth)


def product(rows, n, size):
    """rows x n times n x n, `size` bytes a number."""
    flops = 2 * rows * n * n
    moved = size * (n * n + 2 * rows * n)
    return flops, moved


# FLOP/s and byte/s, measured with four threads
XEON = 888.48e9, 50.81e9
# the same from NVIDIA, for dense BF16
H100 = 989e12, 3.35e12

xeon_ms = 1e3 * floor(*product(16, 16384, 4), *XEON)
h100_us = 1e6 * floor(*product(16, 8192, 2), *H100)

# the 80 GB SXM module
A100 = 312e12, 2.039e12


def ridge_rows(n, size, peak, bandwidth):
    """Rows at which reading and arithmetic take equally long."""
    return size * n * n / (2 * n * n * bandwidth / peak - 2 * size * n)


def step(tokens, gpus=8, peak=280e12, bandwidth=2e12, memory=80e9, link=300e9,
         params=70e9, width=8192, layers=80, size=2):
    """Seconds for one NanoFlow iteration, limited by one resource at a time.
    peak, bandwidth, memory and link (one way) are for one GPU."""
    return dict(
        memory=memory / bandwidth,
        compute=2 * tokens * params / (gpus * peak),
        network=4 * (gpus - 1) * tokens * width * size * layers / (gpus * link))


def in_turn(tokens, gpus=8, peak=280e12, bandwidth=2e12, params=70e9, size=2, **more):
    """The same iteration if a GPU does one operation after another: the
    products with the weights, which overlap their own reads and arithmetic,
    then the reads of keys and values, then the exchanges."""
    whole = step(tokens, gpus=gpus, peak=peak, bandwidth=bandwidth, params=params, size=size, **more)
    weights = params * size / gpus / bandwidth
    return max(weights, whole["compute"]) + whole["memory"] - weights + whole["network"]


def report():
    summary = json.loads((Path(__file__).parent / "roofline-summary.json").read_text())
    four = summary["threads"]["4"]
    n = 16384
    ms = lambda m, rate: 2e3 * m * n * n / (rate * 1e9)
    cpu = []
    for p in four["gemm"]["openblas"]:
        m = p["M"]
        hand = next((q for q in four["gemm"]["skinny"] if q["M"] == m), None)
        cpu.append(dict(rows=m, floor=1e3 * floor(*product(m, n, 4), *XEON),
                        numpy=ms(m, p["median"]), hand=hand and ms(m, hand["median"])))
    gpu = [dict(tokens=t, us=1e6 * floor(*product(t, 8192, 2), *H100),
                intensity=product(t, 8192, 2)[0] / product(t, 8192, 2)[1])
           for t in (1, 16, 64, 256, 318, 319, 512, 1024, 4096)]
    steps = []
    for tokens in (256, 640, 2048):
        for name, link in (("nvlink", 300e9), ("nic", 25e9)):
            for peak in (280e12, 312e12):
                t = step(tokens, link=link, peak=peak)
                steps.append(dict(tokens=tokens, link=name, peak=peak / 1e12,
                                  **{k: 1e3 * v for k, v in t.items()},
                                  rate=tokens / max(t.values()) / 8,
                                  in_turn=1e3 * in_turn(tokens, link=link, peak=peak)))
    balance = 888.48 / four["bandwidth"]["DRAM"]
    return dict(
        cpu=cpu, gpu=gpu, steps=steps,
        ridge=dict(h100=H100[0] / H100[1], a100=A100[0] / A100[1], a100_profiled=280 / 2.039,
                   xeon_read=XEON[0] / XEON[1], xeon_stream=balance),
        ridge_rows=dict(xeon=ridge_rows(n, 4, *XEON), h100=ridge_rows(8192, 2, *H100)),
        break_even={str(p): 40e-3 * 8 * p * 1e12 / 140e9 for p in (280, 312)},
        ceiling={str(p): p * 1e12 / 140e9 for p in (280, 312)},
        sweep=[dict(intensity=p["intensity"], rate=p["median"],
                    share=p["median"] / min(888.48, p["intensity"] * four["bandwidth"]["DRAM"]),
                    share_in_turn=1 / (1 + min(p["intensity"] / balance, balance / p["intensity"])))
               for p in four["sweep"]["DRAM"]])


if __name__ == "__main__":
    print(json.dumps(report(), indent=1))
