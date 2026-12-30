"""pack.py OUT.json GRID_OUTPUT...: the recorded schedules, small enough to send with the page.
For each kernel setting ("lists", "gens") and each schedule ("0,16,80"), 33 characters: MB of the hot file in memory
after every 8 MB of the scan, written as chr(35 + MB)."""
import json, re, sys

runs, key = {}, None
for path in sys.argv[2:]:
    for line in open(path, errors="ignore"):
        if m := re.match(r"## ([ny]) ([\d,]+)\s*$", line):
            key = ("gens" if m[1] == "y" else "lists", m[2])
            runs[key] = {}
        elif key and (m := re.match(r"look t=\S+ scanned=(\d+) hot=(\S+) ", line)):
            runs[key][int(m[1])] = float(m[2])  # the last look at a point comes after the read there
        elif not line.startswith("stat"):
            key = None if line.startswith("##") else key
out = {"lists": {}, "gens": {}}
for (kind, name), looks in runs.items():
    assert sorted(looks) == list(range(0, 257, 8)), (kind, name, len(looks))
    out[kind][name] = "".join(chr(35 + round(48 * looks[at])) for at in sorted(looks))
print({k: len(v) for k, v in out.items()})
json.dump({k: dict(sorted(v.items())) for k, v in out.items()}, open(sys.argv[1], "w"), separators=(",", ":"))
