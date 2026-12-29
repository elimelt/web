"""Cuts the three runs the note shows out of the recorded histories.

    python3 pick_runs.py > runs.json    # then move it beside the figure's model.ts

Values become places and clients become names, times are milliseconds from
the first operation shown, and nothing else changes. A cut keeps the writer
of every value it keeps a read of, apart from the value the run starts with,
so an explanation of the whole run would leave one of the cut. The verdicts
come from explain.py.
"""

import gzip
import json
import os

import explain as X

HERE = os.environ.get("CONSISTENCY_DATA", os.path.dirname(os.path.abspath(__file__)))
NAMES = ["Ana", "Ben", "Cleo"]
# name: file, history, place of each value, time window in ms (or the list in KEEP)
CUTS = {
    "checked": ("lin-sticky-d10-s4", 3, {301: "café", 303: "pier", 103: "park"}, (96.9, 144.9)),
    "local": ("ser-sticky-d10-s1", 8, {101: "park", 202: "pier"}, None),
    "anywhere": ("ser-spread-d10-s3", 48, {203: "park", 303: "pier"}, None),
}
# The operations of a cut, by client, kind, value and invocation time in ms.
KEEP = {
    "local": [(0, "w", 101, 0.342), (1, "w", 202, 3.527), (2, "r", 202, 36.889), (0, "r", 101, 45.765), (1, "r", 202, 53.351)],
    "anywhere": [(1, "w", 203, 76.18), (2, "w", 303, 95.57), (2, "r", 203, 119.84), (1, "r", 303, 124.39)],
}


def cut(name):
    file, index, places, window = CUTS[name]
    with gzip.open(os.path.join(HERE, "data", file + ".jsonl.gz"), "rt") as f:
        ops = next(h for h in map(json.loads, f) if h["index"] == index)["ops"]
    if window:
        kept = [o for o in ops if o["call"] / 1e6 >= window[0] and o["ret"] / 1e6 <= window[1]]
    else:
        kept = [
            next(o for o in ops if (o["p"], o["kind"], o["v"]) == (p, k, v) and abs(o["call"] / 1e6 - t) < 0.01)
            for p, k, v, t in KEEP[name]
        ]
    first = min(o["call"] for o in kept)
    ms = lambda t: round((t - first) / 1e6, 2)
    out = [
        {"who": NAMES[o["p"]], "kind": {"w": "set", "r": "saw"}[o["kind"]], "place": places[o["v"]], "start": ms(o["call"]), "end": ms(o["ret"]), "member": o["m"] + 1, "revision": o["rev"]}
        for o in sorted(kept, key=lambda o: (o["p"], o["call"]))
    ]
    as_ops = [X.Op(o["who"], o["kind"], o["place"], o["start"], o["end"]) for o in out]
    return {
        "source": f"{file} history {index}",
        "ops": out,
        "clock": X.linearizable(as_ops) is not None,
        "own": X.sequential(as_ops) is not None,
        "each": all(v is not None for v in X.causal(as_ops).values()),
    }


print(json.dumps({name: cut(name) for name in CUTS}, ensure_ascii=False, indent=1))
