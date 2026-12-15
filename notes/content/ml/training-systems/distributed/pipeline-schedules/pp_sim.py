"""Replays a pipeline schedule's own per-rank action list under fixed action
costs, with zero communication time, and reports makespan, idle time and peak
in-flight activations per rank.

An action is "<stage><kind><microbatch>", kind F (forward), I (backward for
inputs), W (backward for weights) or B (full backward), exactly as
torch.distributed.pipelining prints its _Action. A rank runs its actions in
list order; an action starts when the rank is free and its dependency has
finished:

  F(s, k)        needs F(s - 1, k)                     (s > 0)
  I(s, k), B(s, k) needs I or B of (s + 1, k), or F(s, k) on the last stage
  W(s, k)        needs I(s, k)

An activation of (s, k) is live from the end of F(s, k) to the end of its
B(s, k) or W(s, k), the rule torch's analyze_pipeline_activation_liveness
uses. Peaks are counted at action ends, in stage-chunks.

  python3 pp_sim.py          prints the unit-cost table used in the note
"""

import re

_ACT = re.compile(r"(\d+)([FIWB])(\d+)$")


def parse(a):
    s, k, mb = _ACT.match(a).groups()
    return int(s), k, int(mb)


def simulate(actions, n_stages, cost):
    """actions: {rank: [action strings]}; cost(rank, kind, stage) -> time."""
    ranks = sorted(actions)
    seqs = {r: [parse(a) for a in actions[r]] for r in ranks}
    nxt = {r: 0 for r in ranks}
    free = {r: 0.0 for r in ranks}
    end = {}
    ops = {r: [] for r in ranks}

    def dep(s, k, mb):
        if k == "F":
            return None if s == 0 else [(s - 1, "F", mb)]
        if k in "IB":
            if s == n_stages - 1:
                return [(s, "F", mb)]
            return [(s + 1, "I", mb), (s + 1, "B", mb)]
        return [(s, "I", mb)]

    progress = True
    while progress:
        progress = False
        for r in ranks:
            while nxt[r] < len(seqs[r]):
                s, k, mb = seqs[r][nxt[r]]
                d = dep(s, k, mb)
                t_dep = 0.0
                if d is not None:
                    hit = [end[x] for x in d if x in end]
                    if not hit:
                        break
                    t_dep = hit[0]
                start = max(free[r], t_dep)
                fin = start + cost(r, k, s)
                end[(s, k, mb)] = fin
                free[r] = fin
                ops[r].append((s, k, mb, start, fin))
                nxt[r] += 1
                progress = True
    if any(nxt[r] < len(seqs[r]) for r in ranks):
        raise RuntimeError("deadlock: " + str({r: seqs[r][nxt[r]] for r in ranks if nxt[r] < len(seqs[r])}))
    t0 = min(o[3] for r in ranks for o in ops[r])
    t1 = max(o[4] for r in ranks for o in ops[r])
    span = t1 - t0
    busy = {r: sum(o[4] - o[3] for o in ops[r]) for r in ranks}
    return {
        "ops": ops,
        "makespan": span,
        "idle": {r: span - busy[r] for r in ranks},
        "idle_frac": {r: (span - busy[r]) / span for r in ranks},
        "peak": {r: peak_inflight(ops[r]) for r in ranks},
    }


def peak_inflight(rank_ops):
    """Peak number of live (stage, microbatch) activations, counted at action ends."""
    split = {(s, mb) for s, k, mb, *_ in rank_ops if k == "I"}
    live = 0
    peak = 0
    for s, k, mb, a, b in sorted(rank_ops, key=lambda o: o[4]):
        if k == "F":
            live += 1
        elif k == "B" or (k == "W" and (s, mb) in split):
            live -= 1
        peak = max(peak, live)
    return peak


def unit_cost(F=1.0, I=1.0, W=1.0):
    """Paper convention: every stage-chunk costs F, I and W; B = I + W."""
    def c(r, k, s):
        return {"F": F, "I": I, "W": W, "B": I + W}[k]
    return c


# Closed forms, with t_F, t_I, t_W the costs of one rank's whole share of the
# model (v chunks) for one microbatch, so a chunk costs t/v.
def closed_idle_fraction(kind, p, m, v=1, tF=1.0, tI=1.0, tW=1.0):
    tB = tI + tW
    busy = m * (tF + tB)
    if kind in ("gpipe", "1f1b"):
        idle = (p - 1) * (tF + tB)
    elif kind in ("interleaved", "loopedbfs"):
        idle = (p - 1) * (tF + tB) / v
    elif kind == "zb1p":  # ZB-H1, Qi et al. Table 2
        idle = (p - 1) * (tF + tI - tW)
    elif kind == "zbh2":
        idle = (p - 1) * (tF + tI - 2 * tW)
    elif kind in ("zbv", "interleavedzb", "dualpipev"):
        # The papers give 0 in steady state, with the optimizer step's
        # synchronisation removed. One synchronised step cannot beat the
        # start-up of the rank holding stage p - 1: p - 1 chunk forwards.
        idle = (p - 1) * tF / v
    else:
        return None
    return idle / (busy + idle)


if __name__ == "__main__":
    import json
    import sys

    data = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else None
    if data:
        n = max(int(s) for s in data["stage_to_rank"]) + 1
        r = simulate({int(k): v for k, v in data["actions"].items()}, n, unit_cost())
        print(r["makespan"], r["idle_frac"], r["peak"])
