"""Pack orders.json for the figures: one string per run, repeated ones kept once.
A step is r (read, with its rows), w (wrote), n (nothing to do) or c (commit);
~3 means that it waited until step 3 and !40001 that it failed with that code.

  python3 export_orders.py orders.json data.json
"""
import json, sys

d = json.load(open(sys.argv[1]))


def pack(run):
    seen, out = {"A": 0, "B": 0}, []
    for s in run["steps"]:
        i = seen[s["who"]]; seen[s["who"]] += 1
        sql = s.get("sql")
        t = ("r" + "+".join(map(str, s.get("rows", []))) if (sql or "").startswith("SELECT")
             else "c" if i == 2 else "w" if sql else "n")
        if s["waited"]: t += "~" + str(s.get("until", ""))
        if "error" in s: t += "!" + s["error"]
        out.append(t)
    return " ".join(out) + "|" + ",".join(f"{k}={v}" for k, v in run["final"])


strings, runs = [], {}
for key, rs in d["runs"].items():
    if "+atomic" in key or "+unique" in key: continue  # quoted in the text, not drawn
    runs[key] = []
    for r in rs:
        p = pack(r)
        if p not in strings: strings.append(p)
        runs[key].append(strings.index(p))
json.dump({"versions": d["versions"], "orders": d["orders"], "strings": strings, "runs": runs},
          open(sys.argv[2], "w"), separators=(",", ":"))
print(len(strings), "different runs of", sum(map(len, runs.values())))
