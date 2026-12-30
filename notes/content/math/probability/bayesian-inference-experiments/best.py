"""How near do the draws come to the best that any rule can do?

python3 best.py > best.txt      (about a minute)

1. For a flat prior and a known number of visitors, the best rule of all, by
   working back from the last visitor through every possible record.
2. For fixed rates, the best size of a test that then settles on the winner.
"""

from math import sqrt

import numpy as np
from scipy import stats

from pages import N, say, simulate, title


def best(n):
    """Smallest expected loss over n visitors, rates from the flat prior, no record."""
    value = np.zeros((n + 2, n + 2, n + 2))  # by A's sign-ups, A's leavers, B's sign-ups
    for t in range(n - 1, -1, -1):
        sa, fa, sb = np.ogrid[: t + 1, : t + 1, : t + 1]
        fb = np.maximum(t - sa - fa - sb, 0)
        pa, pb = (sa + 1) / (sa + fa + 2), (sb + 1) / (sb + fb + 2)
        now = value[: t + 1, : t + 1, : t + 1]
        show_a = pa * (1 + value[1 : t + 2, : t + 1, : t + 1]) + (1 - pa) * value[: t + 1, 1 : t + 2, : t + 1]
        show_b = pb * (1 + value[: t + 1, : t + 1, 1 : t + 2]) + (1 - pb) * now
        value = np.where(sa + fa + sb <= t, np.maximum(show_a, show_b), 0)
        value = np.pad(value, (0, 1)) if t else value
    # Of two rates drawn at random, the higher is 2/3 on average.
    return 2 * n / 3 - float(value.flat[0])


def by_hand(n, record=(0, 0, 0, 0)):
    """The same by plain recursion, to check best() on small n."""
    if not n:
        return 0.0
    sa, fa, sb, fb = record
    pa, pb = (sa + 1) / (sa + fa + 2), (sb + 1) / (sb + fb + 2)
    return max(
        pa * (1 + by_hand(n - 1, (sa + 1, fa, sb, fb))) + (1 - pa) * by_hand(n - 1, (sa, fa + 1, sb, fb)),
        pb * (1 + by_hand(n - 1, (sa, fa, sb + 1, fb))) + (1 - pb) * by_hand(n - 1, (sa, fa, sb, fb + 1)),
    )


def fixed(m, low, high):
    """Expected loss of m visitors each, then the winner; ties go to either."""
    k = np.arange(m + 1)
    a, b = stats.binom(m, low), stats.binom(m, high)
    wrong = (a.pmf(k) * (b.cdf(k - 1) + b.pmf(k) / 2)).sum()
    return (high - low) * (m + (N - 2 * m) * wrong)


title("Best possible against the draws: rates from the flat prior, no record")
for n in range(1, 7):
    assert abs(2 * n / 3 - by_hand(n) - best(n)) < 1e-12
for n in (60, 200):
    runs = 100_000
    rates = np.random.default_rng(1).random((2, runs))
    lost, *_ = simulate("draw", runs, n, rates=rates, start=((0, 0), (0, 0)), seed=n)
    print(f"{n} visitors: best {best(n):.3f}, draws {say(lost)}", flush=True)

title("The best size of a fixed test, 10,000 visitors")
for high in (0.16, 0.20, 0.30):
    sizes = np.arange(20, 4001, 10)
    losses = np.array([fixed(m, 0.15, high) for m in sizes])
    print(f"15% and {high:.0%}: size {sizes[losses.argmin()]} loses {losses.min():.1f}; size 500 loses {fixed(500, 0.15, high):.1f}")
