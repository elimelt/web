"""make_lunch.py: the numbers behind the lunch figure.

Simulates (refsim.py) 16 MiB of memory in which gcc has run once and sits
idle while xz runs, under four rules for whose pages go first, and writes
how many of each program's pages are in which place after every pass.

Usage: python3 -I make_lunch.py traces.packed.json OUT.json
steps[k] = [gcc in use, gcc waiting (standby + modified), gcc lost,
            xz in use, xz waiting, unused frames] after k passes of xz
job      = [soft, hard] faults of xz over its whole run
returns  = {k: [soft, hard]} faults of gcc's second run when xz is stopped
           after k passes and gcc starts again
capped   = {limit: [soft, hard]} faults of gcc when it runs beside bzip2 in
           8 MiB, each held to that many pages in use (0: no limit)
"""
import base64
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import refsim  # noqa: E402

FRAMES = 4096
# name: (eight standby lists, priority of the job's pages, low priority trimmed first)
RULES = {"oldest": (False, 5, True), "reuse": (True, 1, False), "trim": (False, 1, True), "lists": (True, 1, True)}
RETURNS = [2, 5, 20, 57]


def unpack(pk):
    ids, wbits, cbits = (base64.b64decode(pk[k]) for k in ("ids", "w", "code"))
    bit = lambda b, i: b[i >> 3] >> (i & 7) & 1
    pos = n = 0

    def varint():
        nonlocal pos
        v = shift = 0
        while True:
            b = ids[pos]
            pos += 1
            v |= (b & 0x7F) << shift
            if b < 0x80:
                return v
            shift += 7

    epochs, writes = [], []
    for _ in range(pk["epochs"]):
        prev, pages, ws = -1, [], []
        for _ in range(varint()):
            prev += varint() + 1
            pages.append(prev)
            ws.append(bit(wbits, n))
            n += 1
        epochs.append(pages)
        writes.append(ws)
    return {"pages": pk["pages"], "epochs": epochs, "writes": writes,
            "code": [bit(cbits, p) for p in range(pk["pages"])]}


def run(user, job, rule, k, back):
    """gcc once, k passes of xz and, if back, xz stops and gcc runs again."""
    lists, prio, first = RULES[rule]
    passes = [{"run": [(0, e)], "phase": 0} for e in range(len(user["epochs"]))]
    passes += [{"run": [(1, e)], "phase": 1} for e in range(k)]
    if back:
        passes += [{"run": [], "exit": [1], "phase": 2}]
        passes += [{"run": [(0, e)], "phase": 3} for e in range(len(user["epochs"]))]
    procs = [refsim.Proc(user, 5, None), refsim.Proc(job, prio, None)]
    return refsim.simulate(procs, passes, FRAMES, lists, False, None, first)


def capped(a, b, limit):
    n = max(len(a["epochs"]), len(b["epochs"]))
    ends = [len(a["epochs"]) - 1, len(b["epochs"]) - 1]
    passes = [{"run": [(p, e) for p in (0, 1) if e <= ends[p]],
               "exit": [p for p in (0, 1) if e == ends[p]], "phase": 0} for e in range(n)]
    procs = [refsim.Proc(t, 5, limit or None) for t in (a, b)]
    return refsim.simulate(procs, passes, 2048, True, False)["phases"][0][0][:2]


def main():
    traces = {n: unpack(p) for n, p in json.load(open(sys.argv[1])).items()}
    user, job = traces["cc1"], traces["xz"]
    n, k = len(user["epochs"]), len(job["epochs"])
    out = {"frames": FRAMES, "pages": user["pages"], "rules": {}}
    for rule in RULES:
        r = run(user, job, rule, k, False)
        steps = [[w[0], s[0] + m[0], user["pages"] - w[0] - s[0] - m[0], w[1], s[1] + m[1], z]
                 for w, s, m, z in r["snaps"][n - 1:]]
        returns = {str(j): run(user, job, rule, j, True)["phases"][3][0][:2] for j in RETURNS}
        out["rules"][rule] = {"steps": steps, "job": r["phases"][1][1][:2], "returns": returns}
    out["capped"] = {str(c): capped(user, traces["bzip2"], c) for c in (0, 512)}
    text = json.dumps(out, separators=(",", ":")).replace('"rules":{', '"rules":{\n').replace('}},"', '}},\n"')
    open(sys.argv[2], "w").write(text + "\n")


if __name__ == "__main__":
    main()
