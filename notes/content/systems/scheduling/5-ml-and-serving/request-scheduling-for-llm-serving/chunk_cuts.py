"""Reference schedules for the chunked-prefill figure: the ten requests of
fixture.py's "figure" case (Azure conversation trace, requests 37 to 46),
where every request is scheduled by sim.py's "mixed" policy except the
4,073-token prompt, whose prefill is split at given cut points, one chunk per
iteration. Iteration times come from sim.CostModel on cost_model.json.

Writes schedules.json beside the note's figure, which its TypeScript model must
reproduce. Run from notes/:

    python3 content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/chunk_cuts.py
"""

import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import sim  # noqa: E402

COST_JSON = json.loads((HERE / "cost_model.json").read_text())
COST = sim.CostModel(COST_JSON["prefill_ms"], COST_JSON["decode_ms"], sim.look_back(COST_JSON["prefill_ms"]))
REQS = [(0.0, 126, 172), (0.281984, 209, 181), (0.658531, 209, 181), (1.433424, 28, 175),
        (2.055513, 437, 88), (2.182089, 181, 104), (2.36855, 203, 138), (2.510507, 200, 177),
        (2.536968, 4073, 58), (2.611382, 91, 16)]
LONG = 8
OUT = Path("src/figures/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/stall/schedules.json")


def split(cuts, p):
    edges = [0] + sorted(c for c in set(cuts) if 0 < c < p) + [p]
    return [b - a for a, b in zip(edges, edges[1:])]


def run(cuts):
    """Event loop written separately from sim.py's: a request is in one of
    four states (future, queued, prefilling, decoding) and each iteration
    takes its prompt work from the prefilling requests, then from the queue."""
    state = ["future"] * len(REQS)
    todo = [split(cuts, p) if i == LONG else [p] for i, (_, p, _) in enumerate(REQS)]
    gen = [0] * len(REQS)
    first = [None] * len(REQS)
    last = [None] * len(REQS)
    finish = [None] * len(REQS)
    order = []  # decoding requests, in the order they started decoding
    gaps, iters = [], []
    t = 0.0
    while any(s != "done" for s in state):
        for i, (a, _, _) in enumerate(REQS):
            if state[i] == "future" and a <= t:
                state[i] = "queued"
        active = [i for i, s in enumerate(state) if s in ("queued", "prefilling", "decoding")]
        if not active:
            t = min(a for i, (a, _, _) in enumerate(REQS) if state[i] == "future")
            continue
        work = [(i, todo[i][0]) for i, s in enumerate(state) if s == "prefilling"]
        tok = sum(c for _, c in work)
        slots = sum(1 for s in state if s in ("prefilling", "decoding"))
        for i in sorted((i for i, s in enumerate(state) if s == "queued"), key=lambda i: REQS[i][0]):
            c = todo[i][0]
            if slots >= sim.MAX_SEQS or tok + c > sim.MAX_BATCH_TOKENS:
                break
            work.append((i, c))
            state[i] = "prefilling"
            tok += c
            slots += 1
        dec = list(order)
        dt = COST.iteration(tok, len(dec), sum((REQS[i][1] - sum(todo[i])) * c for i, c in work))
        iters.append((t, sum(c for i, c in work if i == LONG), tok, len(dec)))
        t += dt

        def emit(i):
            if gen[i] == 0:
                first[i] = t
            else:
                gaps.append((i, t, t - last[i]))
            last[i] = t
            gen[i] += 1
            if gen[i] >= max(REQS[i][2], 1):
                finish[i] = t
                state[i] = "done"

        for i in dec:
            emit(i)
        order = [i for i in order if state[i] != "done"]
        for i, _ in work:
            todo[i].pop(0)
            if not todo[i]:
                state[i] = "decoding"
                emit(i)
                if state[i] != "done":
                    order.append(i)
    return dict(first=first, finish=finish, gaps=len(gaps), max_gap=max(g for _, _, g in gaps),
                max_gap_at=max(gaps, key=lambda g: g[2])[1], iterations=len(iters),
                carrying=sum(1 for it in iters if it[1] > 0))


def main():
    rng = random.Random(20261222)
    configs = [[], [2048], [512 * k for k in range(1, 8)], [256 * k for k in range(1, 16)], [64 * k for k in range(1, 64)]]
    for _ in range(40):
        configs.append(sorted(rng.sample(range(16, 4073, 16), rng.randint(1, 30))))
    cases = [dict(cuts=c, **run(c)) for c in configs]
    recs, gaps, _ = sim.simulate(REQS, "mixed", COST)
    mixed = dict(first=[r[1] for r in recs], finish=[r[2] for r in recs], gaps=len(gaps), max_gap=max(gaps))
    assert all(abs(a - b) < 1e-12 for a, b in zip(mixed["first"], cases[0]["first"])), "no cuts must equal sim.py mixed"
    OUT.write_text(json.dumps(dict(requests=REQS, mixed=mixed, cases=cases)) + "\n")
    print(OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
