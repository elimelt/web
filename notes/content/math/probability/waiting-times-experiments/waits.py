"""Three waits, measured: is each one memoryless?

  zeros    SHA-256 hashes until one begins with ten zero bits
  repeat   SHA-256 hashes until one agrees with an earlier one in the first 20 bits
  commits  time between commits on CPython's main branch, 2024 and 2025
           (committer times, first parents only; cpython-commit-times.txt is
           `git log --first-parent --format=%ct` at 5a2479894de2, sorted)

Writes waits.json, which the figure reads. About 40 s.
    python3 waits.py > waits.txt
"""
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

here = Path(__file__).parent
RUNS = 10_000


def zeros() -> np.ndarray:
    """Hash 0, 1, 2, ... and note how many hashes each success took."""
    waits, last, i = [], 0, 0
    while len(waits) < RUNS:
        i += 1
        h = sha256(b"zeros%d" % i).digest()
        if h[0] == 0 and h[1] < 64:
            waits.append(i - last)
            last = i
    return np.array(waits)


def repeat() -> np.ndarray:
    waits, i = [], 0
    for _ in range(RUNS):
        seen: set[int] = set()
        while True:
            i += 1
            head = int.from_bytes(sha256(b"repeat%d" % i).digest()[:3], "big") >> 4
            if head in seen:
                break
            seen.add(head)
        waits.append(len(seen) + 1)
    return np.array(waits)


def commits() -> np.ndarray:
    t = np.loadtxt(here / "cpython-commit-times.txt", dtype=np.int64)
    return np.diff(t) / 60


def report(name: str, w: np.ndarray, unit: str) -> dict:
    m = w.mean()
    print(f"\n{name}: {len(w):,} waits, mean {m:.1f} {unit}, median {np.median(w):.1f}, longest {w.max() / m:.1f} means")
    print("  waited (means)  still going   mean still to wait (means)  s.e.")
    for k in (0, 0.5, 1, 2, 3):
        rest = w[w > k * m] - k * m
        print(f"  {k:>6}          {len(rest) / len(w):8.4f}      {rest.mean() / m:8.3f}                    {rest.std() / m / math.sqrt(len(rest)):.3f}")
    # The share still going, at the times where it falls through 99%, 98%, ... down to 20 waits.
    s = np.sort(w) / m
    n = len(s)
    left = np.unique(np.round(n * np.geomspace(1, 20 / n, 90)).astype(int))[::-1]
    curve = [[0, 1]] + [[round(float(s[n - k - 1]), 4), round(k / n, 5)] for k in left if k < n]
    return {"mean": round(float(m), 2), "waits": n, "curve": curve}


def rhythm() -> None:
    """Commits per hour by time of day (UTC) and weekday: is the rate steady?"""
    t = np.loadtxt(here / "cpython-commit-times.txt", dtype=np.int64)
    days = (t[-1] - t[0]) / 86400
    by_hour = np.bincount(t // 3600 % 24, minlength=24) / days
    weekday = (t // 86400 + 3) % 7  # 1 January 1970 was a Thursday; 0 is Monday
    per_day = np.bincount(weekday, minlength=7) / (days / 7)
    print("\ncommits an hour, by hour of the day (UTC):", by_hour.round(2))
    print("commits a day, Monday to Sunday:", per_day.round(1))


if __name__ == "__main__":
    rhythm()
    z, r, c = zeros(), repeat(), commits()
    out = {
        "zeros": report("ten zero bits", z, "hashes"),
        "repeat": report("two alike in 20 bits", r, "hashes"),
        "commits": report("commits to CPython", c, "minutes"),
    }
    print(f"\nexpected means: zeros {2**10}, repeat about sqrt(pi N/2) + 2/3 = {math.sqrt(math.pi * 2**20 / 2) + 2 / 3:.1f}")
    (here / "waits.json").write_text(json.dumps(out) + "\n")
