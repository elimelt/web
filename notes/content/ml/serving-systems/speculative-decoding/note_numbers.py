"""Every number the note computes: python3 note_numbers.py"""

import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent


def tokens(a, g):
    return sum(a**i for i in range(g + 1))


def speedup(a, g, c):
    return tokens(a, g) / (1 + g * c)


print("alpha .8, 4 guesses, c .05:", tokens(0.8, 4), speedup(0.8, 4, 0.05))
for a in (0.5, 0.8, 0.95):
    row = {g: round(speedup(a, g, 0.05), 2) for g in (1, 2, 4, 8, 16, 32)}
    best = max(range(1, 200), key=lambda g: speedup(a, g, 0.05))
    print("alpha", a, row, "best", best, round(speedup(a, best, 0.05), 2),
          "| chance its last guess counts", round(a**best, 3), "next", round(a ** (best + 1), 3),
          "| price", round(0.05 * speedup(a, best, 0.05), 3))

trace = json.loads((HERE / "trace.json").read_text())
for name, t in trace.items():
    r = t["rounds"]
    kept = [x["accepted"] for x in r]
    print(name, "tokens", sum(len(x["emitted"]) for x in r), "from the draft", sum(kept), "passes", len(r),
          "all kept", kept.count(4), "none kept", kept.count(0))
    if name == "code":
        x = r[4]["positions"][0]
        a = [p["alpha"] for y in r for p in y["positions"]]
        print("  overlap at the", len(a), "checked guesses:", round(sum(a) / len(a), 3))
        print("  round 5:", t["pieces"][str(x["x"])], "draft", x["px"], "target", x["qx"], "kept with", x["qx"] / x["px"], "drew", x["u"])

res = json.loads((HERE / "results.json").read_text())
print("weights:", res["models"]["target"]["params"] / res["models"]["draft"]["params"])
for k, v in res["alpha"].items():
    print("overlap", k, round(v["mean"], 3), "p10", round(v["p10"], 3), "above .9", round(v["hist"][-1] / v["n"], 3) if v["hist"] else "")
for k, v in res["runs"].items():
    print("best speedup", k, max((round(g["speedup"], 3), n) for n, g in v["gamma"].items()), "at 8:", round(v["gamma"]["8"]["speedup"], 2))
costs = res["costs"]["1"]
print("one draft step / one target pass:", costs["draft"][0] / costs["target"][0], " 5 tokens / 1:", costs["target"][4] / costs["target"][0])
for key, g in (("code_T1", 4), ("code_T0", 2)):
    run = res["runs"][key]["gamma"][str(g)]
    passes = g * costs["draft"][0] + costs["target"][g]
    print(key, g, "guesses: measured", round(run["speedup"], 2),
          " from the passes alone", round(run["tokens_per_round"] * costs["target"][0] / passes, 2))
d = res["distribution"]
for k in ("spec_vs_plain", "plain2_vs_plain", "buggy_vs_plain"):
    p = np.array(d[k])
    print(k, "of", p.size, "p < .05:", (p < 0.05).sum(), " smallest", p.min())
print("greedy mismatches", res["greedy_mismatches"])
