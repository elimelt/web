# Writes breadboard-mna.fixture.json: random breadboard netlists and their
# node voltages and branch currents, solved independently with numpy. Each
# netlist is solved as one system over all nodes with an extra equation per
# grounded group (V = 0 at the − terminal of that group's first source), by
# least squares, and rejected as singular when the system is rank deficient.
# Run: python3 test/breadboard-mna.gen.py
import json, random
import numpy as np

STRIPS, ROWS = 10, 5
RAIL = STRIPS
NODES = STRIPS + 1
R_VALUES = [1, 2.2, 4.7, 10, 22, 47, 100, 220, 470, 1000]
V_VALUES = [1.5, 5, 9, 12, 120]


def holes():
    return [(n, s) for n in range(STRIPS) for s in range(ROWS)] + [(RAIL, s) for s in range(STRIPS)]


def random_net(rng):
    parts, used = [], set()
    nsrc = rng.choice([1, 1, 2])
    nres = rng.randint(2, 8)
    kinds = ["V"] * nsrc + ["R"] * nres
    # Keep the parts within a few nodes so circuits close into loops.
    nodes = rng.sample(range(NODES), rng.randint(3, 6))
    for k, kind in enumerate(kinds):
        for _ in range(50):
            a, b = rng.sample(nodes, 2)
            ha = (a, rng.randrange(STRIPS if a == RAIL else ROWS))
            hb = (b, rng.randrange(STRIPS if b == RAIL else ROWS))
            if ha in used or hb in used:
                continue
            used.update([ha, hb])
            value = rng.choice(V_VALUES if kind == "V" else R_VALUES)
            parts.append({"id": f"{kind}{k + 1}", "kind": kind, "a": {"node": ha[0], "slot": ha[1]}, "b": {"node": hb[0], "slot": hb[1]}, "value": value})
            break
    return parts


def solve(parts):
    parent = list(range(NODES))

    def find(x):
        while parent[x] != x:
            x = parent[x]
        return x

    for p in parts:
        parent[find(p["a"]["node"])] = find(p["b"]["node"])
    srcs = [p for p in parts if p["kind"] == "V"]
    ground = {}
    for s in srcs:
        ground.setdefault(find(s["b"]["node"]), s["b"]["node"])
    touched = {p["a"]["node"] for p in parts} | {p["b"]["node"] for p in parts}
    live = [n for n in range(NODES) if find(n) in ground and n in touched]
    idx = {n: i for i, n in enumerate(live)}
    live_srcs = [s for s in srcs if s["a"]["node"] in idx]
    nv, ns = len(live), len(live_srcs)
    rows, rhs = [], []
    # KCL at every live node: sum of currents leaving = 0.
    kcl = np.zeros((nv, nv + ns))
    for p in parts:
        a, b = p["a"]["node"], p["b"]["node"]
        if a not in idx:
            continue
        if p["kind"] == "R":
            g = 1 / p["value"]
            for x, y in ((a, b), (b, a)):
                kcl[idx[x], idx[x]] += g
                kcl[idx[x], idx[y]] -= g
        else:
            k = nv + live_srcs.index(p)
            kcl[idx[a], k] += 1
            kcl[idx[b], k] -= 1
    rows += list(kcl)
    rhs += [0.0] * nv
    for s in live_srcs:
        r = np.zeros(nv + ns)
        r[idx[s["a"]["node"]]] = 1
        r[idx[s["b"]["node"]]] = -1
        rows.append(r)
        rhs.append(s["value"])
    for grp, g in ground.items():
        r = np.zeros(nv + ns)
        r[idx[g]] = 1
        rows.append(r)
        rhs.append(0.0)
    if nv + ns == 0:
        return {"error": False, "v": [None] * NODES, "i": {p["id"]: 0 for p in parts}}
    A, y = np.array(rows), np.array(rhs)
    if np.linalg.matrix_rank(A) < nv + ns:
        return {"error": True}
    x, *_ = np.linalg.lstsq(A, y, rcond=None)
    v = [None] * NODES
    for n in live:
        v[n] = float(x[idx[n]])
    cur = {}
    for p in parts:
        a, b = p["a"]["node"], p["b"]["node"]
        if a not in idx:
            cur[p["id"]] = 0.0
        elif p["kind"] == "R":
            cur[p["id"]] = (v[a] - v[b]) / p["value"]
        else:
            cur[p["id"]] = float(x[nv + live_srcs.index(p)])
    return {"error": False, "v": v, "i": cur}


rng = random.Random(20261222)
cases = []
while len(cases) < 120:
    parts = random_net(rng)
    cases.append({"parts": parts, **solve(parts)})
print(sum(c["error"] for c in cases), "singular of", len(cases))
with open(__file__.replace(".gen.py", ".fixture.json"), "w") as f:
    json.dump(cases, f, separators=(",", ":"))
