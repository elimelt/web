"""One line per measured place, for the figure on the page, and the numbers the text quotes.

Reads distortion-prompts.json (written by distortion.py), writes places.json:
P(L) to three digits and, in one digit, whose likeliest word is the author's
(1: the filter's, 2: that of exact conditioning, 3: both, 0: neither).

From notes/: python3 content/ml/serving-systems/structured-output/places.py
"""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
P = json.loads((HERE / "distortion-prompts.json").read_text())

rows = sorted((float(f"{p['PL']:.3g}"), (p["masked_argmax"] == p["word"]) + 2 * (p["exact_argmax"] == p["word"])) for p in P)
(HERE / "places.json").write_text(json.dumps({"expected": [r[0] for r in rows], "right": "".join(str(r[1]) for r in rows)}, separators=(",", ":")))

# Sampling under the mask gives every allowed word at least the probability the
# model gave it, and so does exact conditioning. The two then share at least
# P(L), and their total variation distance is at most 1 - P(L).
assert all(p["tv"] <= 1 - p["PL"] for p in P)

n = len(P)
print(n, "places; the two likeliest words differ at", sum(p["masked_argmax"] != p["exact_argmax"] for p in P))
print("right: filter", sum(r[1] & 1 for r in rows), " exact", sum(r[1] >> 1 for r in rows), " neither", sum(r[1] == 0 for r in rows))
for a, b in ((0, .01), (.01, .1), (.1, .5), (.5, 1.01), (0, .1), (.1, 1.01)):
    s = [r[1] for r in rows if a <= r[0] < b]
    print(f"P(L) {a}-{b}: {len(s)} places, filter {sum(x & 1 for x in s) / len(s):.1%}, exact {sum(x >> 1 for x in s) / len(s):.1%}")
s = [p for p in P if p["PL"] < .01 and p["word"] != "any"]
print("below 1% without any:", len(s), *(f"{k} {sum(p[k] == p['word'] for p in s) / len(s):.1%}" for k in ("masked_argmax", "exact_argmax")))
for k in ("greedy", "masked_argmax", "exact_argmax"):
    print(k, f"{sum(p[k] == p['word'] for p in P) / n:.1%}", {w: sum(p[k] == w == p["word"] for p in P) for w in ("bool", "byte", "float32", "error", "string")})
for lo in (.5, .8, .9):
    s = [p["tv"] for p in P if p["PL"] >= lo]
    print(f"P(L) >= {lo}: {len(s)} places, largest distance {max(s):.3f}")
print("usual spelling only: mean distance", sum(p["tv_canon"] for p in P) / n, "over 0.05 at", sum(p["tv_canon"] > .05 for p in P))
print("usual spelling: exact", sum(p["exact_canon_share"] for p in P) / n, " filter", sum(p["masked_canon_share"] for p in P) / n)
print("sampling: P(author's word) filter", sum(p["m_true"] for p in P) / n, " exact", sum(p["q_true"] for p in P) / n)
