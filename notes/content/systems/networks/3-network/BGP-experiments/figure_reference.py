"""Write figure_fixtures.json: runs of the Python simulator (bgpsim.py) that
the figure's TypeScript model must reproduce event by event.

Cases: both figure presets (clique of 5 with plain policy, the Gao-Rexford
topology) under both events and MRAI 0 and 30 s for several seeds, plus random
topologies: random Gao-Rexford hierarchies (a provider always has a lower
number than its customer, so no AS is indirectly its own provider) and random
connected graphs under the plain policy.

    python3 figure_reference.py > figure_fixtures.json
"""

import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgpsim import Sim  # noqa: E402
from topologies import GAO, clique  # noqa: E402


def record(topo, policy, event, mrai, seed):
    sim = Sim(topo, policy, mrai, seed)
    if event == "withdraw":
        sim.originate(True)
        sim.run_to_quiet()
        sim.reset_clock()
    sim.originate(event == "announce")
    nodes = topo["nodes"]

    def best():
        return [list(sim.best[n][0]) if sim.best[n] is not None else None for n in nodes]

    start = best()
    # One row per event: kind (m = message delivered, t = MRAI timer sent),
    # time, from, to, route carried, receiver's best path after it, and the
    # running count of UPDATEs sent. Only the receiver's best path can change.
    steps = []
    while True:
        r = sim.step()
        if r is None:
            break
        b = sim.best[r["to"]] if r["kind"] == "msg" else None
        steps.append([
            "m" if r["kind"] == "msg" else "t", r["t"], r["from"], r["to"],
            list(r["route"]) if r["route"] is not None else None,
            list(b[0]) if b is not None else None, sim.sent,
        ])
    return {"start": start, "final": best(), "topo": {"nodes": nodes, "edges": [list(e) for e in topo["edges"]], "origin": topo["origin"]},
            "policy": policy, "event": event, "mrai": mrai, "seed": seed, "steps": steps,
            "sent": sim.sent, "withdrawals": sim.withdrawals_sent, "settle": sim.last_delivery}


def random_gr(rng, n):
    edges = []
    for b in range(2, n + 1):
        for a in rng.sample(range(1, b), k=min(b - 1, rng.choice([1, 1, 2]))):
            edges.append((a, b, "p2c"))
    pairs = [(a, b) for a in range(1, n + 1) for b in range(a + 1, n + 1)]
    have = {(min(a, b), max(a, b)) for a, b, _ in edges}
    for a, b in rng.sample(pairs, k=min(len(pairs), n // 2)):
        if (a, b) not in have:
            edges.append((a, b, "peer"))
            have.add((a, b))
    return {"nodes": list(range(1, n + 1)), "edges": edges, "origin": rng.randint(2, n)}


def random_plain(rng, n):
    edges = [(rng.randint(1, b - 1), b, "peer") for b in range(2, n + 1)]
    have = {(a, b) for a, b, _ in edges}
    for _ in range(n):
        a, b = sorted(rng.sample(range(1, n + 1), 2))
        if (a, b) not in have:
            edges.append((a, b, "peer"))
            have.add((a, b))
    return {"nodes": list(range(1, n + 1)), "edges": edges, "origin": rng.randint(1, n)}


def main():
    cases = []
    for topo, policy, name in [(clique(5), "plain", "clique"), (GAO, "gr", "gao")]:
        for event in ("withdraw", "announce"):
            for mrai in (0, 30):
                for seed in range(1, 4):
                    c = record(topo, policy, event, mrai, seed)
                    c["preset"] = name
                    cases.append(c)
    rng = random.Random(20261208)
    for i in range(40):
        n = rng.randint(4, 8)
        gr = i % 2 == 0
        topo = random_gr(rng, n) if gr else random_plain(rng, n)
        cases.append(record(topo, "gr" if gr else "plain", rng.choice(["withdraw", "announce"]), rng.choice([0, 0, 30]), rng.randint(1, 10**6)))
    json.dump({"cases": cases}, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
