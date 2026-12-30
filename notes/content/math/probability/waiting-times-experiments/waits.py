"""Three waits, measured: is each one memoryless?

  zeros    SHA-256 hashes until one begins with ten zero bits
  repeat   SHA-256 hashes until one agrees with an earlier one in the first 20 bits
  commits  time between commits on CPython's main branch, from each one in 2024
           and 2025 to the next. cpython-commit-times.txt is `git log --format=%ct`
           at 5a2479894de2, sorted, from 1 January 2024 to the first commit of
           2026, so that the last wait is measured to its end. All parents are
           followed: at each release the manager's branch is merged into main, and
           `--first-parent` would then skip up to three weeks of commits.

Writes waits.json, which the figure reads. About a minute.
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


def still(w: np.ndarray, k: float) -> float:
    """Mean time still to wait after k means, in means."""
    m = w.mean()
    return (w[w > k * m] - k * m).mean() / m


def by_blocks(w: np.ndarray, size: int) -> None:
    """Standard errors that allow for neighbouring waits being alike."""
    rng = np.random.default_rng(1)
    n = len(w)
    runs = []
    for _ in range(1000):
        starts = rng.integers(0, n - size + 1, n // size + 1)
        again = np.concatenate([w[a:a + size] for a in starts])[:n]
        runs.append([still(again, k) for k in (1, 2, 3)])
    print(f"  s.e. after 1, 2, 3 means, resampling blocks of {size}:", np.std(runs, 0).round(3))


def rhythm_alone(w: np.ndarray, runs: int = 300) -> None:
    """Two years of commits that come at random, at the real rate of each hour of the week."""
    t = np.loadtxt(here / "cpython-commit-times.txt", dtype=np.int64)[:-1]
    hours = 731 * 24
    first = 1704067200 // 3600
    rate = np.bincount((t // 3600) % 168, minlength=168) / np.bincount((first + np.arange(hours)) % 168)
    rng = np.random.default_rng(3)
    out = []
    for _ in range(runs):
        n = rng.poisson(rate[(first + np.arange(hours)) % 168])
        s = np.diff(np.sort(np.repeat(np.arange(hours), n) + rng.random(n.sum()))) * 60
        out.append([still(s, k) for k in (1, 2, 3)] + [(s < 2).mean(), s.mean()])
    m = np.mean(out, 0)
    print(f"  random at the rate of each hour of the week, {runs} simulated histories:")
    print(f"    still to wait after 1, 2, 3 means {m[:3].round(3)}, s.d. between histories {np.std(out, 0)[:3].round(3)}; after 2 means that is {m[1] * m[4]:.0f} minutes")
    print(f"    waits under 2 minutes {m[3]:.1%}, measured {(w < 2).mean():.1%}")


def rhythm() -> None:
    """Commits per hour by time of day (UTC) and weekday: is the rate steady?"""
    t = np.loadtxt(here / "cpython-commit-times.txt", dtype=np.int64)[:-1]
    days = 731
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
    print(f"  after 2 means, {2 * c.mean():.0f} minutes, still to wait {still(c, 2) * c.mean():.0f} minutes")
    print(f"  still going after 6 means: {(c > 6 * c.mean()).mean():.1%}, {(c > 6 * c.mean()).sum()} waits; longest {c.max() / 60:.0f} hours")
    for size in (1, 100, 400):
        by_blocks(c, size)
    rhythm_alone(c)
    going, exact, squares = 1.0, 0.0, 0.0  # sums of tails: chance that the first k heads all differ
    for k in range(10_000):
        exact += going
        squares += (2 * k + 1) * going
        going *= 1 - k / 2**20
    se = math.sqrt(squares - exact**2) / math.sqrt(RUNS)
    print(f"\nexpected means: zeros {2**10}; repeat {exact:.1f}, measured {(r.mean() - exact) / se:.1f} standard errors away")
    (here / "waits.json").write_text(json.dumps(out) + "\n")
