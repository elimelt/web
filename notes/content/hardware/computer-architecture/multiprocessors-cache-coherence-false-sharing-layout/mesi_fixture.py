"""Writes the false-sharing-layout test fixture from mesi_reference.py, the
message-passing directory MESI simulation in ../multiprocessors-cache-coherence-experiments.

Random traces of loads and stores by two cores to one line are run through
that simulation; after every access the fixture records both cores' states
and whether the access took data from or invalidated the other core's copy
(a transfer) or got its data from the directory (memory or shared cache).

    python3 mesi_fixture.py ../../../../quartz-site/plugins/mdx/test/false-sharing-layout.fixture.json
"""
import json
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "multiprocessors-cache-coherence-experiments"))
from mesi_reference import Sim  # noqa: E402


def trace(steps):
    sim = Sim("MESI", 2)
    out = []
    for c, op in steps:
        before = dict(sim.counts)
        sim.op(c, op)
        d = {k: sim.counts[k] - before[k] for k in ("fromCache", "invalidations", "fromMemory")}
        if d["fromCache"] or d["invalidations"]:
            kind = "transfer"
        elif d["fromMemory"]:
            kind = "memory"
        else:
            kind = "hit"
        out.append(["".join(sim.state), kind])
    return out


def main(path):
    rng = random.Random(20261222)
    cases = []
    for _ in range(300):
        n = rng.randint(1, 30)
        steps = [(rng.randrange(2), rng.choice(["load", "store"])) for _ in range(n)]
        cases.append(["".join(f"{c}{o[0]}" for c, o in steps), trace(steps)])
    with open(path, "w") as fh:
        fh.write('{"generator": "mesi_fixture.py via mesi_reference.Sim(\\"MESI\\", 2)", "cases": [\n')
        fh.write(",\n".join(json.dumps(c, separators=(",", ":")) for c in cases))
        fh.write("\n]}\n")
    print(len(cases), "traces")


if __name__ == "__main__":
    main(sys.argv[1])
