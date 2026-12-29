#!/usr/bin/env python3
"""progs.py N BLOCKS SEED: N programs of reads for racheck, on a file of BLOCKS blocks. Some are pure patterns, most mix them."""
import random, sys
n, blocks, seed = map(int, sys.argv[1:])
r = random.Random(seed)
fixed = ["0", "0 1", "0 1 4 12 28", "0 1 4 12 28 60 92", "0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16", "9 8 7 6 5 4 3 2 1 0", "5", "5 6 7 8 9 10", "0 2 4 6 8 10 12 14 16 18 20",
         "10 12 14 16", "3 40 17 9 22", "0-15 16-31 32-47", "0-31", "0-40", "0 100 1 101 2 102 3 103 4 104 5 105", "0 8 16 24 32", "20-23 24-27 28-31", "0 1 1 1", "7-8 9 10 11", "0-3 1-6 5-20", "0 4 13 12", "0 4 13 40 71", "0 1 2 3 4 5 6", "0 1 4 12 16 24 32 48 64", "0 100 1 101 4", "0 64 1 65 2 66 3 67 4 68 5 69 6 70", " ".join(map(str, range(128))), "0-127", "0 2 4 6 8 10 12 14 16 18 20 22 24"]
for p in fixed: print(" ".join(x for x in p.split() if int(x.split("-")[-1]) < blocks) or "0")
for _ in range(n - len(fixed)):
    out, at = [], r.choice([0, 0, r.randrange(blocks)])
    for _ in range(r.randint(1, 14)):
        size = r.choice([1, 1, 1, 1, 2, 3, 4, 8, 16, r.randint(1, 60)])
        a = min(at, blocks - 1); b = min(a + size - 1, blocks - 1)
        out.append(str(a) if a == b else f"{a}-{b}")
        k = r.random()
        if k < .55: at = b + 1
        elif k < .65: at = b
        elif k < .75: at = b + 2
        elif k < .85: at = b + r.randint(1, 40)
        elif k < .9: at = max(0, a - r.randint(1, 10))
        else: at = r.randrange(blocks)
        if at >= blocks: at = r.randrange(blocks)
    print(" ".join(out))
