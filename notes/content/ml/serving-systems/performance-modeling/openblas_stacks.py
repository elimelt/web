"""Where NumPy spends Y = X @ W: stops the process at random moments and
counts the function it is in. Needs gdb and Linux. It gives shares of
samples, not times, so the machine need not be quiet.

    OPENBLAS_NUM_THREADS=1 python3 openblas_stacks.py > results/stacks.json
"""
import json
import os
import random
import re
import subprocess
import sys
import time
from collections import Counter

LOOP = """
import sys, numpy as np
M, K = int(sys.argv[1]), 8192
r = np.random.default_rng(0)
W = r.standard_normal((K, K), dtype=np.float32)
X = r.standard_normal((M, K), dtype=np.float32)
Y = np.empty((M, K), np.float32)
print("go", flush=True)
while True: np.matmul(X, W, out=Y)
"""


def sample(pid):
    out = subprocess.run(["gdb", "-p", str(pid), "-batch", "-ex", "bt 8"],
                         capture_output=True, text=True).stdout
    frames = re.findall(r"^#\d+\s+(?:0x[0-9a-f]+ in )?(\S+) \(", out, re.M)
    return next((f for f in frames if f != "??"), "unknown")


def main():
    import numpy
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 40
    result = dict(numpy=numpy.__version__, matrix=8192, samples=n, threads=1, seen={})
    for M in (1, 2, 16, 1024):
        p = subprocess.Popen([sys.executable, "-c", LOOP, str(M)], stdout=subprocess.PIPE,
                             env=dict(os.environ, OPENBLAS_NUM_THREADS="1"))
        p.stdout.readline()
        random.seed(M)
        seen = Counter()
        for _ in range(n):
            time.sleep(random.uniform(0.2, 0.6))
            seen[sample(p.pid)] += 1
        p.kill()
        result["seen"][M] = dict(seen.most_common())
        print(M, result["seen"][M], file=sys.stderr, flush=True)
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
