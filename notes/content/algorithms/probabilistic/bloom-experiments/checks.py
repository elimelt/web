# Numbers in the note that come from a formula or a small simulation.
#   python3 checks.py            closed forms
#   python3 checks.py leveldb    LevelDB's loop in filters of a few dozen keys
import math
import sys

import numpy as np

from theory import fpr_blocked_exact, fpr_std, occupancy_moments


def left(b, k, i, line=512):
    """Absent keys per million left after i probes, when a key sets k random bits of one line."""
    load = line / b  # keys per line, on average
    most = int(load + 20 * math.sqrt(load) + 50)
    n = np.arange(most + 1)
    p = np.exp(-load + n * math.log(load) - np.array([math.lgamma(x + 1) for x in n]))
    return 1e6 * float(np.sum(p * occupancy_moments(line, i, most * k)[n * k]))


def bits_needed(rate, f):
    lo, hi = 4.0, 40.0
    for _ in range(22):
        b = (lo + hi) / 2
        best = min(f(b, k) for k in range(max(1, int(b * 0.4)), int(b * 0.8) + 2))
        lo, hi = (b, hi) if best > rate else (lo, b)
    return hi


def leveldb(n, b, loop, rng):
    k, bits = int(b * 0.69), max(64, (n * b + 7) // 8 * 8)
    filters, absent = max(20, 100000 // n), 400

    def positions(count):
        if not loop:
            return rng.integers(0, bits, size=(filters, count, k))
        h = rng.integers(0, 2**32, size=(filters, count), dtype=np.uint64)
        step = ((h >> np.uint64(17)) | (h << np.uint64(15))) % 2**32
        return np.stack([(h + np.uint64(j) * step) % 2**32 % bits for j in range(k)], -1).astype(int)

    f = np.arange(filters)[:, None, None]
    array = np.zeros((filters, bits), bool)
    array[f, positions(n)] = True
    return 100 * array[f, positions(absent)].all(-1).mean()


if sys.argv[1:] == ["leveldb"]:
    rng = np.random.default_rng(1)
    for n in (17, 40, 200, 2000):
        print(n, "keys:", f"{leveldb(n, 10, True, rng):.2f}% with its loop, {leveldb(n, 10, False, rng):.2f}% with independent probes")
else:
    for b, k in ((10, 3), (10, 6), (10, 7), (10, 8), (10, 14), (5, 7)):
        print(f"{b} bits, {k} probes: {1 - math.exp(-k / b):.1%} ones, {fpr_std(b, k):.3%} pass")
    print(f"one line, 10 bits, 6 probes: {fpr_blocked_exact(10, 6, 512):.3%}")
    for rate in (0.01, 0.001, 0.0001):
        one_line = bits_needed(rate, lambda b, k: fpr_blocked_exact(b, k, 512))
        print(f"{rate:.2%}: floor {math.log2(1 / rate):.1f}, anywhere {bits_needed(rate, fpr_std):.1f}, one line {one_line:.1f} bits per key")
    after = [1e6] + [left(50, 23, i) for i in range(1, 24)]
    print("one line, 50 bits, per million:", ", ".join(f"{k} probes {1e6 * fpr_blocked_exact(50, k, 512):.3f}" for k in range(16, 36)))
    rng = np.random.default_rng(1)
    h, bits = rng.integers(0, 2**32, 200000, dtype=np.uint64), []
    for _ in range(30):
        bits.append(h >> np.uint64(23))
        h = h * np.uint64(0x9E3779B9) % 2**32
    different = (np.diff(np.sort(np.array(bits), 0), axis=0) != 0).sum(0) + 1
    print(f"new loop, 30 probes: {different.mean():.1f} different bits, {512 * (1 - (511 / 512) ** 30):.1f} for random draws")
    print("one line, 50 bits, 23 probes, left after each:", " ".join(f"{v:.6g}" for v in after))
    print("share that each probe lets through:", " ".join(f"{b / a:.2f}" for a, b in zip(after, after[1:])))
