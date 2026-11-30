"""Unit-time simulation of randomized work stealing on the fib(n) fork-join DAG.

This is the independent reference for the WorkStealingStepper figure and the
source of the large-P results in the note (P > 2 was not measured on hardware).

Model (child stealing with join counters, as in TBB, rayon or ForkJoinPool):
  * fib(k), k < 2, is a leaf: one unit of work.
  * fib(k), k >= 2, is a spawn node (one unit): it pushes fib(k-1) on the
    bottom of the worker's deque and the worker continues with fib(k-2).
  * Each spawn has a join node (one unit), run by whichever worker finishes
    the spawn's second child.
  So T1 = 3 F(n+1) - 2 nodes and the span is T_inf = 2n - 1 (n >= 1).

Each tick, workers act in order 0..P-1. A worker with an assigned node runs it.
Otherwise it pops the bottom of its own deque and runs that node in the same
tick. Otherwise it spends the tick on one steal attempt: a victim chosen
uniformly from the other workers (mulberry32, as in the figure); on success the
victim's top task becomes the thief's assigned node for the next tick. Every
worker-tick is therefore one node of work or one steal attempt, so
P * T_P = T1 + attempts exactly.

  python3 ws_sim.py fixtures > ws-sim-fixtures.json   # traces for the figure's test
  python3 ws_sim.py sweep    > ws-sim-sweep.json      # P up to 64, 10 seeds
"""
import json
import sys


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def fib_numbers(n):
    f = [0, 1]
    while len(f) <= n + 2:
        f.append(f[-1] + f[-2])
    return f


def simulate(n, P, seed, record=False):
    rand = mulberry32(seed)
    # A node is a tuple: ("call", k, join_id) or ("join", join_id).
    # joins[j] = [pending_children, parent_join_id or -1, k]
    joins = []
    deques = [[] for _ in range(P)]  # index 0 is the top, the end is the bottom
    assigned = [None] * P
    work = attempts = steals = 0
    t = 0
    done = False
    trace = []  # per tick: list of (kind, label) per worker; kind 0 work, 1 stole, 2 failed
    peak_deque = 0
    assigned[0] = ("call", n, -1)

    def finish(j):
        # A child of join j finished; return the join node if it is now ready.
        if j < 0:
            return "root"
        joins[j][0] -= 1
        if joins[j][0] == 0:
            return ("join", j)
        return None

    while not done:
        t += 1
        row = []
        for w in range(P):
            node = assigned[w]
            if node is None and deques[w]:
                node = deques[w].pop()
            if node is None:
                attempts += 1
                if P > 1:
                    v = int(rand() * (P - 1))
                    if v >= w:
                        v += 1
                    if deques[v]:
                        assigned[w] = deques[v].pop(0)
                        steals += 1
                        row.append((1, v))
                        continue
                    row.append((2, v))
                else:
                    row.append((2, -1))
                continue
            work += 1
            assigned[w] = None
            if node[0] == "call":
                _, k, parent = node
                row.append((0, "f%d" % k))
                if k < 2:
                    r = finish(parent)
                else:
                    joins.append([2, parent, k])
                    j = len(joins) - 1
                    deques[w].append(("call", k - 1, j))
                    r = ("call", k - 2, j)
            else:
                j = node[1]
                row.append((0, "j%d" % joins[j][2]))
                r = finish(joins[j][1])
            if r == "root":
                done = True
            elif r is not None:
                assigned[w] = r
            peak_deque = max(peak_deque, len(deques[w]))
        if record:
            trace.append({"row": row, "deques": [[d[1] for d in q] for q in deques]})
    out = {"n": n, "P": P, "seed": seed, "T": t, "work": work, "attempts": attempts, "steals": steals, "peak_deque": peak_deque}
    if record:
        out["trace"] = trace
    return out


def closed(n):
    F = fib_numbers(n)
    return 3 * F[n + 1] - 2, (2 * n - 1 if n >= 1 else 1)


def fixtures():
    out = []
    for n in [1, 2, 3, 5, 8, 10, 12]:
        for P in [1, 2, 3, 4, 8]:
            for seed in [1, 7, 42]:
                r = simulate(n, P, seed, record=(n <= 8))
                if "trace" in r:
                    r["cells"] = ["".join("w" if c[0] == 0 else ("s" if c[0] == 1 else ".") for c in tk["row"]) for tk in r["trace"]]
                    r["deques"] = [tk["deques"] for tk in r["trace"]]
                    del r["trace"]
                out.append(r)
    return out


def sweep():
    rows = []
    for n in [12, 16, 20, 24]:
        T1, Tinf = closed(n)
        for P in [1, 2, 4, 8, 16, 32, 64]:
            runs = [simulate(n, P, s) for s in range(1, 11)]
            for r in runs:
                assert r["work"] == T1 and P * r["T"] == T1 + r["attempts"]
            Ts = sorted(r["T"] for r in runs)
            As = sorted(r["attempts"] for r in runs)
            Ss = sorted(r["steals"] for r in runs)
            rows.append({
                "n": n, "P": P, "T1": T1, "Tinf": Tinf,
                "T_median": (Ts[4] + Ts[5]) / 2, "T_min": Ts[0], "T_max": Ts[-1],
                "lower_bound": max(T1 / P, Tinf),
                "speedup_median": T1 / ((Ts[4] + Ts[5]) / 2),
                "attempts_median": (As[4] + As[5]) / 2, "attempts_max": As[-1],
                "steals_median": (Ss[4] + Ss[5]) / 2, "steals_max": Ss[-1],
                "attempts_over_P_Tinf_max": As[-1] / (P * Tinf),
                "excess_over_Tinf_max": (Ts[-1] - T1 / P) / Tinf,
            })
    return rows


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "sweep"
    data = fixtures() if what == "fixtures" else sweep()
    json.dump(data, sys.stdout, separators=(",", ":") if what == "fixtures" else (",", ": "), indent=None if what == "fixtures" else 1)
    print()
