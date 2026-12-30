"""Why writing attention out by hand is slow at 1,500 positions. Needs the machine to itself.

  python score_table.py OUT.json

One layer of base.en's shape (8 heads of width 64), random numbers. The table of scores is computed and
softmaxed three ways: into new memory each time, as torch code usually does; into memory that is already there;
and with torch's own routine, which never keeps the table. Medians of 15 runs, ms, and ns for each score.
"""
import json, sys, time
import numpy as np, torch

torch.set_num_threads(2)
rng, out = torch.Generator().manual_seed(0), {"torch": torch.__version__, "threads": 2, "positions": {}}


def ms(f, n=15):
    f(), f()
    t = []
    for _ in range(n):
        a = time.perf_counter(); f(); t.append((time.perf_counter() - a) * 1e3)
    return float(np.median(t))


for T in (250, 500, 750, 1000, 1500):
    q, k, v = (torch.randn(1, 8, T, 64, generator=rng) for _ in range(3))
    kt, s, w, a = k.transpose(2, 3).contiguous(), torch.empty(1, 8, T, T), torch.empty(1, 8, T, T), torch.empty(1, 8, T, 64)

    def reused():
        torch.matmul(q, kt, out=s); s.mul_(0.125); torch.softmax(s, -1, out=w); torch.matmul(w, v, out=a)

    r = {"new memory": ms(lambda: torch.softmax(q @ kt * 0.125, -1) @ v), "reused memory": ms(reused),
         "torch's routine": ms(lambda: torch.nn.functional.scaled_dot_product_attention(q, k, v))}
    out["positions"][T] = {"table MB": 8 * T * T * 4 / 1e6, "ms": {x: round(y, 3) for x, y in r.items()},
                           "ns per score": {x: round(y * 1e6 / (8 * T * T), 2) for x, y in r.items()}}
    print(T, out["positions"][T])
json.dump(out, open(sys.argv[1], "w"), indent=1)
