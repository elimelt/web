"""Reference values for the IndexLab figure's test, computed independently of
the figure's TypeScript: random index expressions over the CUDA thread
indices, evaluated here for every lane of one warp of a block(32, 8) launch,
and costed with warp_rules.py (the sector and bank rules written from the
CUDA documentation for optimizing-gpu-kernels).

Run from this directory:
  python3 make_fixture.py > ../../../../quartz-site/plugins/mdx/test/index-lab.fixture.json
"""
import json
import os
import random
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "optimizing-gpu-kernels-experiments"))
from warp_rules import sectors, wavefronts  # noqa: E402

N = 8192
TILE = 32
NAMES = ["threadIdx.x", "threadIdx.y", "blockIdx.x", "blockIdx.y", "blockDim.x", "blockDim.y", "N", "TILE", "j"]


def gen(rng, depth=0):
    """A random expression whose value stays non-negative, so C's truncating
    division and Python's floor division agree."""
    if depth > 2 or rng.random() < 0.3:
        return rng.choice(NAMES + [str(rng.choice([1, 2, 3, 4, 7, 8, 16, 31, 32, 33, 64]))])
    op = rng.choice(["+", "*", "*", "/", "%"])
    a, b = gen(rng, depth + 1), gen(rng, depth + 1)
    if op in "/%":
        b = str(rng.choice([2, 4, 8, 32, 33]))
    return f"({a} {op} {b})"


def evaluate(expr, env):
    import re
    py = re.sub(r"[A-Za-z_][A-Za-z_0-9]*(?:\.[xy])?", lambda m: f"env[{m.group(0)!r}]", expr).replace("/", "//")
    return eval(py, {"__builtins__": {}}, {"env": env})


def main():
    rng = random.Random(20261222)
    cases = []
    while len(cases) < 60:
        expr = gen(rng)
        if "threadIdx.x" not in expr:
            expr = f"(threadIdx.x * {rng.choice([1, 2, 3, 8, 32, 33])} + {expr})"
        warp = {"bx": rng.randrange(N // 32), "by": rng.randrange(N // 8), "w": rng.randrange(8), "j": rng.choice([0, 8, 16, 24])}
        words = []
        for lane in range(32):
            t = warp["w"] * 32 + lane
            env = {"threadIdx.x": t % 32, "threadIdx.y": t // 32, "blockIdx.x": warp["bx"], "blockIdx.y": warp["by"],
                   "blockDim.x": 32, "blockDim.y": 8, "N": N, "TILE": TILE, "j": warp["j"]}
            words.append(int(evaluate(expr, env)))
        w = np.array([words], dtype=np.int64)
        act = np.ones_like(w, dtype=bool)
        cases.append({"expr": expr, "warp": warp, "words": words,
                      "sectors": int(sectors(w * 4, act)[0]), "wavefronts": int(wavefronts(w, act)[0])})
    json.dump({"N": N, "cases": cases}, sys.stdout)


if __name__ == "__main__":
    main()
