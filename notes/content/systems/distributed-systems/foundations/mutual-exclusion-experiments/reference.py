"""Replays figure scenarios through the benchmarked algorithm classes.

The Ricart-Agrawala and Lamport classes in dme_bench.py ran as real processes
over TCP. Here a discrete-event driver with fixed per-link delays stands in
for the network, so the figure's model (DmeSpacetime, model.ts) can be checked
against the same code. Writes the fixture used by the figure's tests:

  python3 reference.py > ../../../../../quartz-site/plugins/mdx/test/dme-spacetime.fixture.json
"""

import heapq
import json
import random
import sys

sys.path.insert(0, __import__("os").path.dirname(__file__))
from dme_bench import Lamport, RicartAgrawala  # noqa: E402

N = 3
DELAYS = [[0, 2.0, 3.1], [2.4, 0, 1.6], [2.7, 2.2, 0]]
PRESETS = {
    "tie": {"delay": DELAYS, "hold": 1.5, "requests": [{"p": 0, "t": 0}, {"p": 1, "t": 0.5}]},
    "queue": {"delay": DELAYS, "hold": 2, "requests": [{"p": 0, "t": 0}, {"p": 1, "t": 0.4}, {"p": 2, "t": 3.4}]},
    "lone": {"delay": DELAYS, "hold": 1.5, "requests": [{"p": 0, "t": 0}]},
}


def simulate(algo, sc):
    heap, seq = [], [0]
    state = {"t": 0.0}
    msgs, cs = [], []
    busy = [False] * N

    def push(t, kind, data):
        heapq.heappush(heap, (t, seq[0], kind, data))
        seq[0] += 1

    class FakeNode:
        def __init__(self, me):
            self.me = me

        def send(self, to, msg):
            t = state["t"]
            rec = {"from": self.me, "to": to, "kind": msg["k"], "ts": msg["ts"], "send": t, "recv": t + sc["delay"][self.me][to]}
            msgs.append(rec)
            push(rec["recv"], "deliver", (self.me, to, msg))

        def granted(self):
            cs.append({"p": self.me, "ts": algos[self.me].my_ts, "t0": state["t"], "t1": None})
            push(state["t"] + sc["hold"], "exit", self.me)

    nodes = [FakeNode(i) for i in range(N)]
    cls = RicartAgrawala if algo == "ra" else Lamport
    algos = [cls(nodes[i], i, N) for i in range(N)]
    for r in sc["requests"]:
        push(r["t"], "request", r["p"])
    steps = 0
    while heap and steps < 500:
        t, _, kind, data = heapq.heappop(heap)
        state["t"] = t
        steps += 1
        if kind == "request":
            if not busy[data]:
                busy[data] = True
                algos[data].request()
        elif kind == "exit":
            for c in cs:
                if c["p"] == data and c["t1"] is None:
                    c["t1"] = t
            busy[data] = False
            algos[data].release()
        else:
            frm, to, msg = data
            algos[to].on_msg(frm, msg)
    r3 = lambda x: round(x * 1000) / 1000  # noqa: E731
    rows = [["msg", m["from"], m["to"], m["kind"], m["ts"], r3(m["send"]), r3(m["recv"])] for m in msgs]
    rows += [["cs", c["p"], c["ts"], r3(c["t0"]), r3(c["t1"] if c["t1"] is not None else -1)] for c in cs]
    return rows


def main():
    rng = random.Random(2026)
    cases = []
    for name, sc in PRESETS.items():
        for algo in ("ra", "lamport"):
            cases.append({"name": name, "algo": algo, "scenario": sc, "trace": simulate(algo, sc)})
    for i in range(60):
        delay = [[0 if p == q else round(rng.uniform(0.5, 4), 1) for q in range(N)] for p in range(N)]
        reqs = sorted(({"p": rng.randrange(N), "t": round(rng.uniform(0, 12), 1)} for _ in range(rng.randint(1, 7))), key=lambda r: r["t"])
        sc = {"delay": delay, "hold": round(rng.uniform(0.3, 3), 1), "requests": reqs}
        for algo in ("ra", "lamport"):
            cases.append({"name": f"random-{i}", "algo": algo, "scenario": sc, "trace": simulate(algo, sc)})
    json.dump(cases, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
