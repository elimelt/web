"""Counts from mesi_reference.py, the simulator that reacts to one message at a time.

1. Every trace of up to five loads and stores by two cores, with and without
   E: the states after each access and what the access waited for. And the
   pairs of states two caches can be in. The figures' own models are tested
   against these.
2. The three programs in the note's table, one per extra state.

    python3 trips.py <where to write the traces>
"""
import json
import sys
from itertools import product

from mesi_reference import DIR, Sim

OPS = [(c, op) for c in (0, 1) for op in ("load", "store")]


def step(sim, core, op):
    """Runs one access; '.' if it hit, else m(emory), c(ache) or p(ermission)."""
    before, memory, cache = len(sim.log), sim.counts["fromMemory"], sim.counts["fromCache"]
    sim.op(core, op)
    if len(sim.log) == before:
        return "."
    if sim.counts["fromMemory"] > memory:
        return "m"
    return "c" if sim.counts["fromCache"] > cache else "p"


def trace(protocol, ops):
    sim, out = Sim(protocol, 2), ""
    for core, op in ops:
        waited = step(sim, core, op)
        out += waited + "".join(sim.state)
    return out


def program(protocol, cores, ops):
    sim = Sim(protocol, cores)
    trips = sum(step(sim, c, op) != "." for c, op in ops)
    return dict(trips=trips, writebacks=sim.counts["writebacks"], fromMemory=sim.counts["fromMemory"], messages=len(sim.log))


PROGRAMS = {
    "E: one core loads then stores, 10 lines": ("MSI", "MESI", 1, [(0, "load"), (0, "store")], 10),
    "E: another core has read the line first": ("MSI", "MESI", 2, [(1, "load"), (0, "load"), (0, "store")], 10),
}


def pairs():
    """The pairs of states two caches reach by up to six loads, stores and evictions."""
    seen = set()
    for ops in product([(c, op) for c in (0, 1) for op in ("load", "store", "evict")], repeat=6):
        sim = Sim("MESI", 2)
        for core, op in ops:
            seen.add("".join(sim.state))
            sim.op(core, op)
    return sorted(seen)


def main(path):
    cases = {"pairs": pairs()}
    for protocol in ("MSI", "MESI"):
        for n in range(1, 6):
            for ops in product(OPS, repeat=n):
                cases[protocol + " " + "".join(f"{c}{op[0]}" for c, op in ops)] = trace(protocol, ops)
    with open(path, "w") as f:
        json.dump(cases, f, separators=(",", ":"))
    print(len(cases) - 1, "traces, state pairs", cases["pairs"])

    for name, (a, b, cores, ops, lines) in PROGRAMS.items():
        print(name, {p: lines * program(p, cores, ops)["trips"] for p in (a, b)})
    turns = [(t % 2, op) for t in range(20) for op in ("load", "store")]
    print("20 turns, load then store:", {p: program(p, 2, turns)["trips"] for p in ("MSI", "MESI")})
    print("20 turns, one atomic:", {p: program(p, 2, [(t % 2, "store") for t in range(20)])["trips"] for p in ("MSI", "MESI")})
    relay = [(0, "store"), (1, "load")] * 10
    print("O: one writes, one reads, 10 rounds:", {p: program(p, 2, relay) for p in ("MESI", "MOESI")})
    for cores in (4, 8):
        print(f"F: {cores} cores read one line in turn:", {p: program(p, cores, [(c, 'load') for c in range(cores)]) for p in ("MESI", "MESIF")})


if __name__ == "__main__":
    main(sys.argv[1])
