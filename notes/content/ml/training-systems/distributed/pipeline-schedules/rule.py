"""What a pipeline does when every free GPU follows one order of preference
among forward passes (F), input gradients (I) and weight gradients (W), and
holds at most `cap` microbatches, from the start of a forward pass to the end
of the weight gradient.

Writes rule.json, the reference for the figure's own model, and prints the
other numbers the note gives. The makespan of every run is computed a second
time by pp_sim.py, which replays each GPU's list of jobs.

  python3 content/ml/training-systems/distributed/pipeline-schedules/rule.py
"""

import json
import pathlib
from itertools import permutations

from pp_sim import simulate


def greedy(p, m, order, cap, cost):
    """Returns (time the last job ends, most microbatches held per GPU, job lists)."""
    end = {}  # (job, gpu, microbatch) -> time it ends
    count = [dict.fromkeys(order, 0) for _ in range(p)]
    free = [0.0] * p
    held = [0] * p
    jobs = {g: [] for g in range(p)}

    def ready(kind, g, t):
        j = count[g][kind]
        if j == m:
            return False
        done = lambda *key: end.get(key, float("inf")) <= t + 1e-9
        if kind == "F":
            return count[g]["F"] - count[g].get("W", count[g].get("B")) < cap(g) and (g == 0 or done("F", g - 1, j))
        if kind == "W":
            return done("I", g, j)
        return done("F", g, j) and (g == p - 1 or done(kind, g + 1, j))

    t = 0.0
    while True:
        for g in range(p):
            if free[g] > t + 1e-9:
                continue
            for kind in order:
                if ready(kind, g, t):
                    j = count[g][kind]
                    count[g][kind] += 1
                    end[(kind, g, j)] = free[g] = t + cost[kind]
                    jobs[g].append(f"{g}{kind}{j}")
                    held[g] = max(held[g], count[g]["F"] - count[g].get("W", count[g].get("B")))
                    break
        ahead = [e for e in end.values() if e > t + 1e-9]
        if not ahead:
            break
        t = min(ahead)
    assert all(n == m for c in count for n in c.values())
    last = max(end.values())
    again = simulate(jobs, p, lambda r, k, s: cost[k])["makespan"]
    assert abs(again - last) < 1e-9, (again, last)
    return last, held, jobs


ONE = {"F": 1, "I": 1, "W": 1, "B": 2}

if __name__ == "__main__":
    out = {"1f1b": greedy(4, 8, "BF", lambda g: 4 - g, ONE)[:2]}
    for cap in range(4, 9):
        for o in map("".join, permutations("FIW")):
            out[f"{o} {cap}"] = greedy(4, 8, o, lambda g: cap, ONE)[:2]
    pathlib.Path(__file__).with_name("rule.json").write_text(json.dumps(out, indent=0) + "\n")
    print({k: v for k, v in out.items()})

    print("8 GPUs, 24 microbatches, floor", 3 * 24 + 7)
    print("  1F1B", greedy(8, 24, "BF", lambda g: 8 - g, ONE)[0])
    for o in map("".join, permutations("FIW")):
        print(" ", o, "no limit", greedy(8, 24, o, lambda g: 99, ONE)[0])
    print("  IFW by limit", {c: greedy(8, 24, "IFW", lambda g: c, ONE)[0] for c in range(8, 12)})

    # Operation counts of one transformer layer, Qi et al. 2024, Table 1:
    # F 24h + 4s, I 24h + 8s, W 24h, for width h and sequence length s.
    for s_over_h in (1 / 6, 1024 / 2304, 1):
        f = 24 + 4 * s_over_h
        c = {"F": 1, "I": (24 + 8 * s_over_h) / f, "W": 24 / f}
        floor = 3 + 8 * sum(c.values())
        print(f"s/h {s_over_h:.2f} I {c['I']:.3f} W {c['W']:.3f} floor {floor:.2f}",
              {o: round(greedy(4, 8, o, lambda g: 99, c)[0], 2) for o in map("".join, permutations("FIW"))})
