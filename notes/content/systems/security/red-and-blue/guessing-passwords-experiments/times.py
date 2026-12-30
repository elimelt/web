"""The figure's numbers, worked out in whole numbers and fractions as a second opinion.

Run: python3 times.py > times.json  (reads prices.json)
"""
import json
import pathlib
from fractions import Fraction

here = pathlib.Path(__file__).parent
prices = json.loads((here / "prices.json").read_text())["prices"]
CHOICES = {
    "common": 10_000,
    "pin": 10**6,
    "words4": 7776**4,
    "chars8": 94**8,
    "words6": 7776**6,
    "chars16": 94**16,
}

out = {}
for way, p in prices.items():
    for name, n in CHOICES.items():
        for copies in (1, 1000, 10**9):
            half = Fraction(n, 2) * Fraction(repr(p["fastest"])) / copies
            out[f"{way} {name} {copies}"] = float(half)
print(json.dumps({"seconds_for_half": out,
                  "possibilities": {k: str(v) for k, v in CHOICES.items()}}, indent=1))
