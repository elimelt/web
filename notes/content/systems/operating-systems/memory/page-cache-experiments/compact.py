#!/usr/bin/env python3
"""compact.py OUT GUEST_LOG BLOCKS...: keeps, from racheck's output in guest logs, each program and the runs of blocks fetched for each read."""
import re, sys
out, *rest = sys.argv[1:]
lines = []
for path, sizes in zip(rest[::2], rest[1::2]):
    sizes = sizes.split(",")
    for l in open(path, errors="replace"):
        if "KERNEL" in l or "RA " in l[:40]: lines.append("# " + re.findall(r"\d+\.\d+\.\d+", l)[-1]); lines.append("# blocks " + sizes[0])
        elif l.startswith("SECOND"): lines.append("# blocks " + sizes[1])
        elif l.startswith("P "):
            p, *reads = [x.strip() for x in l[2:].split("|")]
            got = []
            for r in reads:
                runs = []
                for a, n in re.findall(r"(?:^| )(\d+)\+(\d+)", r):
                    a, n = int(a), int(n)
                    if runs and sum(runs[-1]) == a: runs[-1][1] += n
                    else: runs.append([a, n])
                got.append(",".join(f"{a}+{n}" for a, n in runs))
            lines.append(p + "|" + "|".join(got))
open(out, "w").write("\n".join(lines) + "\n")
