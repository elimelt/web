"""python3 modes-runs.py CONSOLE... > modes-runs.jsonl: one line for each setting that guest-modes.sh tried.
free_2mb: whole blocks that were free before; huge: huge pages at once, of 64 wanted; stalls: faults that compacted;
moved: pages copied meanwhile, by whomever; huge_later: huge pages after 12 more seconds."""
import json
import re
import sys

for path in sys.argv[1:]:
    text = open(path, errors="replace").read()
    kernel = re.search(r"(6\.18\.\d+|7\.4\.\d+)$", text, re.M)[1]
    for m in re.finditer(r"MODE (\S+) (\S+) seed (\d) \S+ ([^\n]*)\n(\{.*\})", text):
        free, run = list(map(int, m[4].split())), json.loads(m[5])
        print(json.dumps({"kernel": kernel, "defrag": m[1], "advised": m[2] == "huge", "seed": int(m[3]), "free_2mb": free[9] + 2 * free[10],
                          "huge": run["huge"], "stalls": run["stalls"], "moved": run["moved"], "huge_later": run["huge_mb_later"] // 2}))
