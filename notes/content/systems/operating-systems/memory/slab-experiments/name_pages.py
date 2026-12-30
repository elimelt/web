#!/usr/bin/env python3
"""name_pages.py LOG > pages.json: from the maps that names.c printed in the guest, the step at
which each name was dropped. 0: the place was empty from the start; 99: the name stayed."""
import json, re, sys

maps = []
for line in open(sys.argv[1]):
    if line.startswith("## step"):
        maps.append({})
    elif m := re.match(r"m ([0-9a-f]+) \d ([.sulzo]+)$", line.strip()):
        maps[-1][m[1]] = m[2]
before = maps.pop(0)  # step -1: pages of names that were there before the program ran
maps = [{pfn: page for pfn, page in m.items() if pfn not in before} for m in maps]


def names(page):
    return [c in "uolz" for c in page]  # not ".", empty, nor "s", waiting in an array


pages = []
for pfn, page in maps[0].items():
    row = []
    for i, here in enumerate(names(page)):
        gone = next((s for s, m in enumerate(maps) if s and not (pfn in m and names(m[pfn])[i])), 99)
        row.append(gone if here else 0)
    if any(row):
        pages.append(row)
total = sum(v > 0 for p in pages for v in p)
dropped = [total - sum(v > s for p in pages for v in p) for s in range(len(maps))]
last = max([0] + [s for s in range(1, len(maps)) if dropped[s] > dropped[s - 1]])
held = [len(m) for m in maps[: last + 1]]  # pages the kernel still had for the cache
json.dump({"places": len(pages[0]), "names": total, "dropped": dropped[: last + 1], "held": held, "pages": pages},
          sys.stdout, separators=(",", ":"))
for s, m in enumerate(maps):
    t = "".join(m.values())
    print(s, "pages", len(m), "names", sum(map(sum, map(names, m.values()))), "in arrays", t.count("s"), file=sys.stderr)
