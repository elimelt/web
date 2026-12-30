"""python3 sparse-runs.py CONSOLE... > sparse-runs.jsonl: one line for each run of sparse.c in a guest.
samples: [second, resident MB, free MB of the machine, MB in huge pages]; -2 is before the program wrote anything,
-1 while it did. Second 0 is just after it gave memory back."""
import json
import re
import sys

for path in sys.argv[1:]:
    text = open(path, errors="replace").read()
    kernel = re.search(r"(6\.18\.\d+|7\.4\.\d+)$", text, re.M)[1]
    for run in re.split(r"\n(?=(?:GIVE|TOUCH) )", text)[1:]:
        kind, enabled, none = re.match(r"(\w+) enabled=(\w+) max_ptes_none=(\d+)", run).groups()
        count = [dict((k, int(v)) for k, v in re.findall(r"(\w+) (\d+)", line)) for line in re.findall(r"^oom_kill.*$", run, re.M)]
        rows = [[float(x) if "." in x else int(x) for x in line.split()] for line in re.findall(r"^-?\d+ [\d.]+ \d+ \d+$", run, re.M)]
        change = {k: count[-1][k] - count[0][k] for k in count[0]} if len(count) > 1 else {}
        print(json.dumps({"kernel": kernel, "program": kind.lower(), "enabled": enabled, "max_ptes_none": int(none), "killed": change.get("oom_kill", 0) > 0,
                          "split_as_underused": change.get("thp_underused_split_page"), "collapsed": change.get("thp_collapse_alloc"), "samples": rows}, separators=(",", ":")))
