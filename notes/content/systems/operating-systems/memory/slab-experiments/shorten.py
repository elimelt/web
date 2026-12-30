#!/usr/bin/env python3
"""shorten.py LOG > short: keeps the first of the repeated runs in a log of the lab guest and
checks that the repeats took the same path and, unless an interrupt came, cost the same."""
import re, sys

seen, out = {}, []
for part in open(sys.argv[1]).read().split("@@ ")[1:]:
    part = re.split(r"\nGUEST-DONE|\n\[ ", part)[0].rstrip("\n")
    name, rows = part.split("\n", 1)
    if name not in seen:
        # page numbers become small numbers, in the order in which the pages first appear
        ids = {}
        lines = []
        for l in rows.split("\n"):
            f = l.split()
            if f[0] in ("a", "f", "b", "g"):
                f[3] = str(ids.setdefault(f[3], len(ids)))
            lines.append(" ".join(f))
        seen[name] = [l.split() for l in lines]
        out.append(name + "\n" + "\n".join(lines))
        continue
    path = off = n = 0
    for f, g in zip(seen[name], (l.split() for l in rows.split("\n"))):
        if f[0] in ("a", "f", "b", "g"):
            n += 1
            path += f[4:] != g[4:]
            off += f[2] == g[2] == "0" and abs(int(f[1]) - int(g[1])) > 0.03 * int(f[1])
    print(f"{name}: {n} calls, {path} took another path, {off} cost over 3% more or less", file=sys.stderr)
sys.stdout.write("@@ " + "\n@@ ".join(out) + "\n")
