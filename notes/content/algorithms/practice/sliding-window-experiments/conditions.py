"""The nine problems of the note's figure, each put to the two-pointer loop and to
brute force on every short input over a small alphabet.

  python3 conditions.py             # prints the table, about 5 s
  python3 conditions.py --fixture   # also writes conditions.json, which the figure's test reads
"""
import json
import random
import sys
from itertools import product


def loop(A, ok, longest):
    """The note's loop. `ok` looks at the whole window, so this is not O(n)."""
    l, best = 0, None
    for r in range(len(A)):
        while l <= r and ok(A[l:r + 1]) != longest:
            if not longest:
                best = r - l + 1 if best is None else min(best, r - l + 1)
            l += 1
        if longest and l <= r:
            best = r - l + 1 if best is None else max(best, r - l + 1)
    return best


def brute(A, ok, longest):
    lengths = [j - i for i in range(len(A)) for j in range(i + 1, len(A) + 1) if ok(A[i:j])]
    return (max if longest else min)(lengths) if lengths else None


# id: (alphabet, longest inputs tried, test of one window, is the longest wanted?)
PROBLEMS = {
    "repeat": ("abcd", 7, lambda w: len(set(w)) == len(w), True),
    "exactly": ("abc", 7, lambda w: len(set(w)) == 2, True),
    "spread": (range(6), 6, lambda w: max(w) - min(w) <= 2, True),
    "change": ("abc", 7, lambda w: len(w) - max(map(w.count, set(w))) <= 1, True),
    "average": (range(5), 6, lambda w: sum(w) >= 2 * len(w), True),
    "sum": (range(-3, 4), 6, lambda w: sum(w) <= 2, True),
    "mirror": ("abc", 7, lambda w: w == w[::-1], True),
    "contains": ("abcd", 7, lambda w: set("abc") <= set(w), False),
    "enough": (range(-5, 8), 4, lambda w: sum(w) >= 7, False),
}

if __name__ == "__main__":
    out = {}
    for name, (alphabet, most, ok, longest) in PROBLEMS.items():
        tried, wrong = 0, None
        for n in range(1, most + 1):
            for A in product(alphabet, repeat=n):
                tried += 1
                if loop(A, ok, longest) != brute(A, ok, longest):
                    wrong = A
                    break
            if wrong:
                break
        verdict = f"wrong on {wrong}: {loop(wrong, ok, longest)}, best {brute(wrong, ok, longest)}" if wrong else "right"
        print(f"{name:9} {tried:7,} inputs  {verdict}")
        rng = random.Random(name)
        inputs = [[rng.choice(alphabet) for _ in range(rng.randint(1, 9))] for _ in range(60)]
        out[name] = {
            "works": wrong is None,
            "tried": tried,
            "cases": [[A, loop(A, ok, longest), brute(A, ok, longest)] for A in inputs],
        }
    if "--fixture" in sys.argv:
        with open("conditions.json", "w") as f:
            json.dump(out, f, separators=(",", ":"))
