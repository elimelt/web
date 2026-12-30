#!/usr/bin/env python3
"""export.py OUT > cuts.json: the replayed runs as the page uses them. Each row of a run is a call (c), a write (w) or a
flush (f), with its second (t). For writes and flushes, `o` holds one letter for each combination of the writes since the
last flush, counted in binary with the first write as the lowest bit; the letter names a state in `states`.
Rows after the last one that changes what can be found are dropped."""
import json, os, sys
out = sys.argv[1]; states = []
def letter(s):
    if s not in states: states.append(s)
    return chr(97 + states.index(s))
def label(r):
    if r["what"] == "journal":
        n = r["blocks"] - bool(r["holds"])
        return "journal: list of changed blocks" if n == 0 else f"journal: {n} changed block{'s' * (n > 1)}"
    return {"commit": "journal: commit block", "journal superblock": "journal: where it starts"}.get(r["what"], r["what"] if not r["what"].startswith("block 2") else "the other program’s own data")
def export(name):
    rows = []
    for r in json.load(open(f"{out}/{name}/cuts.json")):
        if "call" in r:
            if not r["call"].endswith("returns") and r["call"] != "start": rows.append(dict(t=r["t"], c=r["call"]))
            continue
        o = "".join(letter({k: v for k, v in s.items() if k.startswith("config")} | ({"fsck": s["fsck"]} if name.startswith("append") else {})) for s in r["after"].values())
        rows.append(dict(t=r["t"], f=1, o=o) if "flush" in r else dict(t=r["t"], w=label(r), at=r["block"], o=o))
    seen, last = set(), 0
    for i, r in enumerate(rows):
        if "o" in r and (len(set(r["o"])) > 1 or r["o"][0] not in seen): last = i; seen |= set(r["o"])
        if "c" in r: last = i
    while last + 1 < len(rows) and "f" not in rows[last] and any("f" in r for r in rows[last:]): last += 1
    return rows[:last + 1]
names = sorted(n for n in os.listdir(out) if os.path.exists(f"{out}/{n}/cuts.json"))
runs = {n: export(n) for n in names}
print('{"states":' + json.dumps(states, separators=(",", ":"), ensure_ascii=False) + ',\n"runs":{\n' + ",\n".join(f'"{n}":' + json.dumps(r, separators=(",", ":"), ensure_ascii=False) for n, r in runs.items()) + "\n}}")
