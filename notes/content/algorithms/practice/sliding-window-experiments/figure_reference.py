"""Writes figure_fixtures.json: answers and brute-force element touches from
algos.py on seeded random inputs, which the figure's tests
(quartz-site/plugins/mdx/test/slide-window.test.mjs) compare with the
browser model.

  python3 figure_reference.py
"""
import json
import random

import algos

rng = random.Random(20261208)
cases = []
for _ in range(150):
    n = rng.randint(1, 20)
    alpha = "abcdef"[: rng.randint(2, 6)]
    s = "".join(rng.choice(alpha) for _ in range(n))
    (best, touches) = algos.longest_unique_brute(s)
    _, slide = algos.longest_unique_sliding(s)
    cases.append({"kind": "longest-unique", "seq": s, "param": "", "best": best, "brute": touches, "sliding": slide})
for _ in range(150):
    n = rng.randint(1, 20)
    alpha = "ABCDE"[: rng.randint(2, 5)]
    s = "".join(rng.choice(alpha) for _ in range(n))
    t = "".join(rng.choice(alpha) for _ in range(rng.randint(1, 4)))
    (ans, touches) = algos.min_cover_brute(s, t)
    _, slide = algos.min_cover_sliding(s, t)
    cases.append({"kind": "min-cover", "seq": s, "param": t, "best": ans[0], "start": ans[1], "brute": touches, "sliding": slide})
for _ in range(100):
    n = rng.randint(1, 12)
    A = [rng.randint(-20, 20) for _ in range(n)]
    k = rng.randint(1, n)
    cases.append({"kind": "window-max", "seq": ", ".join(map(str, A)), "param": str(k), "outputs": algos.window_max_naive(A, k)})
with open("figure_fixtures.json", "w") as f:
    json.dump(cases, f, separators=(",", ":"))
print(len(cases), "cases")
