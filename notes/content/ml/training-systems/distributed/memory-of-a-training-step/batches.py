"""Records one training step of the 4-layer model at eight batch sizes and with
Adam's three implementations. Every number in the note's first figure comes
from here. Counts only, no timing.

    OMP_NUM_THREADS=1 python3 batches.py        # writes batches.json

Sequences are 64 tokens long, so the batch size alone sets the token count.
The step runs the same operations in the same order at every batch size, so
one event index means the same moment in all eight recordings. Adam's
implementations change the update and nothing before it. The script stops if
either ever fails.
"""
import json
import sys

import torch

import memtrack
import timeline as T

S = 64
BATCHES = [1, 2, 4, 6, 8, 12, 16, 24]
KINDS = ["loop", "foreach", "fused"]
BUCKETS = 120
# What the figure stacks, by how long it lives. The curves are in KiB, and
# "peaks" is in bytes.
GROUPS = {
    "state": ["param", "opt"],
    "saved": ["act", "wcopy", "recomp"],
    "grad": ["grad"],
    "temp": ["temp"],
}


def record(b, kind):
    T.SHAPES["x"] = (b, S)
    tl, info = T.run("x", "none", kind)
    res = T.summarize(tl, info, "none")
    print(f"batch {b:2d} {kind:7s} {res['events']} events, peak {res['peak'] / 2**20:8.2f} MiB in {res['peak_where']}", flush=True)
    return tl, res


def groups(tot, unit=1):
    return [round(sum(tot[c] for c in cats) / unit) for cats in GROUPS.values()]


def highest(samples, lo, hi, buckets):
    """The fullest event in each of `buckets` equal parts of lo..hi-1, and both ends."""
    n = hi - lo
    keep = {lo, hi - 1}
    for k in range(min(buckets, n)):
        part = range(lo + k * n // buckets, max(lo + (k + 1) * n // buckets, lo + k * n // buckets + 1))
        keep.add(max(part, key=lambda i: samples[i][6]))
    return keep


def main():
    runs = {(kind, b): record(b, kind) for kind in KINDS for b in BATCHES}
    update = {kind: [x[0] for x in runs[kind, 1][0].samples].index("optimizer") for kind in KINDS}
    for (kind, b), (tl, _) in runs.items():
        mine, first, loop = tl.samples, runs[kind, 1][0].samples, runs["loop", b][0].samples
        if [(x[0], x[4]) for x in mine] != [(x[0], x[4]) for x in first]:
            sys.exit(f"batch {b} ran other operations: the recordings can't share an axis")
        if [x[5] for x in mine[:update[kind]]] != [x[5] for x in loop[:update["loop"]]]:
            sys.exit(f"Adam {kind} changed the step before the update")

    n = update["loop"]
    phases = [memtrack.PHASES.index(x[0]) for x in runs["loop", 1][0].samples[:n]]
    keep = set()
    for ph in sorted(set(phases)):
        lo, hi = phases.index(ph), n - phases[::-1].index(ph)
        for b in BATCHES:
            keep |= highest(runs["loop", b][0].samples, lo, hi, max(1, BUCKETS * (hi - lo) // n))
    keep = sorted(keep)
    out = dict(
        torch=torch.__version__, config=T.CFG, seq=S, params=runs["loop", 1][1]["n_params"], events=n,
        groups=list(GROUPS), index=keep, phase=[phases[i] for i in keep], batches=[], updates={},
    )
    for b in BATCHES:
        tl, res = runs["loop", b]
        out["batches"].append(dict(
            batch=b, tokens=b * S, end_forward=res["end_forward_cats"], act_formula=res["act_analytic"],
            before={k: v["total"] for k, v in res["phase_peak"].items() if k != "optimizer"},
            live=[groups(tl.samples[i][5], 1024) for i in keep],
        ))
    for kind in KINDS:
        at = update[kind]
        total = len(runs[kind, 1][0].samples)
        ix = set()
        for b in BATCHES:
            ix |= highest(runs[kind, b][0].samples, at, total, 30)
        ix = sorted(ix)
        # Batch sizes differ here only by the token ids, a few kilobytes.
        out["updates"][kind] = dict(
            events=total - at, index=[i - at for i in ix],
            live=[[groups(runs[kind, b][0].samples[i][5], 1024) for i in ix] for b in BATCHES],
        )
    out["peaks"] = [dict(kind=kind, batch=b, peak=res["peak"], phase=res["peak_phase"], where=res["peak_where"],
                         groups=groups(tl.samples[res["peak_index"]][5]), phase_peak={k: v["total"] for k, v in res["phase_peak"].items()})
                    for (kind, b), (tl, res) in runs.items()]
    json.dump(out, open("batches.json", "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
