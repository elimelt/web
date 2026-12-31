"""Checks the numbers in the ski rental note. Python 3, standard library only.

    python3 check.py > check.txt

Times and costs are in units of the purchase price: renting costs 1 per unit
of time, buying costs B = 1. The idle gaps are the times between commits to
CPython's main branch in 2024 and 2025, recorded for the waiting times note.
"""

import math
from fractions import Fraction
from pathlib import Path

E = math.e
BEST = E / (E - 1)


def cost(wait: float, end: float, buy: float = 1.0) -> float:
    """Rent until `wait`, then buy, if the season is still on."""
    return end if end < wait else wait + buy


print("1. Fixed waits: worst ratio to min(end, B), over ends from 0.001 B to 10 B")
ends = [i / 1000 for i in range(1, 10001)]
for wait in (0.25, 0.5, 0.9, 1.0, 1.1, 1.5, 2.0):
    print(f"   wait {wait:4.2f} B: {max(cost(wait, t) / min(t, 1) for t in ends):.3f}")

print("\n2. Random wait with density e^x / (e - 1) on [0, 1]: expected ratio by end")
N = 200_000
waits = [math.log(1 + (i + 0.5) / N * (E - 1)) for i in range(N)]  # quantiles
for end in (0.1, 0.5, 0.9, 1.0, 3.0):
    print(f"   end {end:3.1f} B: {sum(cost(w, end) for w in waits) / N / min(end, 1):.4f}")
print(f"   e/(e - 1) = {BEST:.4f}")

print("\n3. Ends drawn from e^-t: mean cost of a fixed wait, and the mean minimum")
lasts = [-math.log(1 - (i + 0.5) / N) for i in range(N)]
for wait in (0.0, 0.5, 1.0, 3.0, math.inf):
    print(f"   wait {wait:3.1f} B: {sum(cost(wait, t) for t in lasts) / N:.4f}")
print(f"   minimum: {sum(min(t, 1) for t in lasts) / N:.4f} (1 - 1/e = {1 - 1 / E:.4f})")

print("\n4. Whole days, B = 10, exact fractions")
B = 10


def day_cost(buy_on: int, last: int) -> int:
    return last if last < buy_on else buy_on - 1 + B


def ratio_at(p: list, last: int) -> Fraction:
    """Expected ratio if the season ends after day `last`. p[0] is the chance of day 1."""
    return sum(q * day_cost(i + 1, last) for i, q in enumerate(p)) / Fraction(min(last, B))


r = Fraction(B - 1, B)
rule = [r ** (B - i) for i in range(1, B + 1)]
rule = [x / sum(rule) for x in rule]
for name, p in (("day 10 only", [Fraction(0)] * 9 + [Fraction(1)]), ("equal chances", [Fraction(1, 10)] * 10), ("chances growing by 10/9 a day", rule)):
    w = max(ratio_at(p, e) for e in range(1, 3 * B))
    d = next(e for e in range(1, B + 1) if ratio_at(p, e) == w)
    print(f"   {name}: {float(w):.4f}, first if the season ends after day {d}")
print(f"   1 / (1 - (1 - 1/B)^B) = {float(1 / (1 - r**B)):.4f}")
# The matching lower bound: the season ends after each day with chance 1/B.
tail = [r**d for d in range(0, 2000)]
for buy_on in (1, 5, 10, 40):
    mean = sum(float(tail[d]) for d in range(buy_on - 1)) + B * float(tail[buy_on - 1])
    print(f"   ends with chance 1/10 a day, buy on day {buy_on}: mean cost {mean:.6f}")
print(f"   mean minimum {float(sum(tail[:B])):.6f}, ratio {B / float(sum(tail[:B])):.4f}")

print("\n5. Idle gaps between commits; one hour idle costs 1, a start costs B")
stamps = [int(x) for x in (Path(__file__).parents[3] / "math/probability/waiting-times-experiments/cpython-commit-times.txt").read_text().split()]
NEW_YEAR_2025 = 1735689600
gaps = [(b - a) / 60 for a, b in zip(stamps, stamps[1:])]
y24 = [g for g, s in zip(gaps, stamps) if s < NEW_YEAR_2025]
y25 = [g for g, s in zip(gaps, stamps) if s >= NEW_YEAR_2025]
print(f"   {len(y24)} gaps in 2024, {len(y25)} in 2025")


def total(gs: list, wait: float, buy: float) -> float:
    return sum(cost(wait, g, buy) for g in gs)


for buy in (60, 240):
    least = sum(min(g, buy) for g in y25)
    fitted = min(range(0, 1500), key=lambda w: total(y24, w, buy))
    print(f"   B = {buy} min, mean minimum {least / len(y25):.1f} min a gap. Multiples of the minimum in 2025:")
    print(f"      off at once                 {total(y25, 0, buy) / least:.2f}")
    print(f"      off after B                 {total(y25, buy, buy) / least:.2f}")
    # Exact mean over the random wait: BEST * min(g, B) for every gap.
    print(f"      off after a random wait     {sum(buy * sum(cost(w, g / buy) for w in waits[1000::2000]) / len(waits[1000::2000]) for g in y25) / least:.2f}")
    print(f"      off after {fitted:3d} min, 2024's best {total(y25, fitted, buy) / least:.2f}")
    print(f"      never off                   {sum(y25) / least:.2f}")

print("\n6. Predictions: wait m B if a long season is predicted, B/m if a short one")
for m in (1.0, 0.5, 0.25):
    right = max(max(cost(m, t) / min(t, 1) for t in ends if t >= 1), max(cost(1 / m, t) / min(t, 1) for t in ends if t < 1))
    wrong = max(max(cost(m, t) / min(t, 1) for t in ends if t < 1 or m == 1), max(cost(1 / m, t) / min(t, 1) for t in ends if t >= 1))
    print(f"   m = {m:4.2f}: right {right:.3f}, wrong {wrong:.3f}")

print("\n7. Stored prompt, Gemini 3.1 Pro Preview, December 2026, dollars per million tokens")
full, cached, hour = 2.00, 0.20, 4.50
print(f"   deleting costs {full - cached:.2f} at the next use, storage {hour:.2f} an hour: break-even {60 * (full - cached) / hour:.0f} min")
