"""Train configurations of twotower.py and keep their vectors, which twotower.py
itself does not. Same arguments and seeds as run_all.sh.

  python save_models.py ratings.csv models/ full-s0 inb256-s0 inb256-logq-s0 ...

A name is full|inb<batch>, then optionally -logq, -stream or -stream39 (the estimate starts
at 10,000 steps or at 39), then
-d<numbers per vector> if not 32, then -s<seed>.
Writes models/<name>.npz with U, V and the training counts of every book.
"""
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import twotower as tt


def run(data, name):
    base, batch, kind, dim, seed = re.fullmatch(r"(full|inb)(\d*)-?(logq|stream39|stream)?(?:-d(\d+))?-s(\d)", name).groups()
    return tt.train(data, "full" if base == "full" else "inbatch", int(batch or 512), kind is not None,
                    int(seed), int(dim or 32), 10, 0.005, 0.0, "stream" if kind and kind.startswith("stream") else "exact",
                    start=10000 if kind == "stream" else None)


if __name__ == "__main__":
    data, out = tt.load(sys.argv[1]), Path(sys.argv[2])
    for name in sys.argv[3:]:
        f = out / f"{name}.npz"
        if f.exists():
            continue
        U, V, counts = run(data, name)
        np.savez(f, U=U, V=V, counts=counts)
        _, ranks, *_ = tt.evaluate(data, U, V, counts)
        print(name, f"recall@50 {(ranks <= 50).mean():.4f}", flush=True)
