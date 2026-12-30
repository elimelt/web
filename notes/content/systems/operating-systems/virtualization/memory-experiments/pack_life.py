#!/usr/bin/env python3
"""pack_life.py OUT RUN.json...
Turns runs of run_life.py into the two lines that the page draws, in MiB against seconds since life.c started: what the
guest counts as in use (MemTotal - MemFree), and the QEMU process's anonymous memory. Prints the levels of every run."""
import json, re, sys

out, *runs = sys.argv[1:]
pack = {}
for path in runs:
    d = json.load(open(path))
    zero = d["guest"][0][0]
    first = {}
    for t, _, _, what in d["guest"]: first.setdefault(what, []).append(t)
    def starts(what):  # every time this step begins
        rows, prev = [], None
        for t, _, _, w in d["guest"]:
            if w == what and prev != what: rows.append(round(t - zero, 1))
            prev = w
        return rows
    held = lambda t: next(v for s, v in d["host"] if s - zero >= t) / 1024
    steps = {w: starts(w) for w in ("take", "hold", "freed", "refused-ENOMEM") if starts(w)}
    end = d["guest"][-1][0] - zero
    pack.setdefault(d["mode"], []).append(dict(
        steps=steps, end=round(end, 1),
        events=[[round(t - zero, 1), e] for t, e in d["events"] if e.startswith("balloon")],
        order=[int(re.search(r"-?\d+$", e).group()) for _, e in d["events"] if "order" in e],
        levels=dict(before=round(held(1)), held=round(held(steps["hold"][0] + 2)), freed=round(held(steps["freed"][0] + 7.5)),
                    again=round(held(steps["hold"][1] + 2)), last=round(d["host"][-1][1] / 1024)),
        host=[[round(t - zero, 1), round(v / 1024)] for t, v in d["host"] if t >= zero],
        guest=[[round(t - zero, 1), round((total - free) / 1024)] for t, free, total, _ in d["guest"]]))
for mode, rs in pack.items():
    for r in rs: print(mode, r["levels"], r["steps"], r["events"], r["order"], r["end"])
if out != "-": json.dump(pack, open(out, "w"), separators=(",", ":"))
