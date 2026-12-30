"""Cut the recorded results down to what the note's figures load.

python3 make_figure_data.py <join-experiments> <figures folder>
reads results.json and planner_costs.json there, and plans.json here.
"""
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).parent


def sweep(src):
    rows = json.load(open(src / "planner_costs.json"))["rows"]
    cases = json.load(open(src / "results.json"))["cases"]
    here = lambda r: r["scale"] == 10_000_000 and r["layout"] == "rand" and r["k"] >= 100
    cost = {}
    for rpc in ("4", "1.1"):
        cost[rpc] = [{"k": r["k"], "loop": round(r["nestloop"]), "hash": round(r["hash"])}
                     for r in rows if here(r) and r["rpc"] == float(rpc)]
    ms = {}
    for c in cases:
        name = {"nestloop": "loop", "hash": "hash"}.get(c["method"])
        if here(c) and name:
            ms.setdefault(c["k"], {"k": c["k"]})[name] = c["median_ms"]
    return {"cost": cost, "ms": [ms[k] for k in sorted(ms)]}


def flat(node, depth=0):
    """A plan as lines, top first; the hash table's build step is not a line."""
    kind = node["Node Type"]
    kids = node.get("Plans", [])
    if kind in ("Aggregate", "Hash"):
        return flat(kids[0], depth)
    if kind == "Bitmap Heap Scan":  # one lookup in the index, then the rows
        kids = []
    line = {"depth": depth, "step": kind, "guess": node["Plan Rows"],
            "actual": node["Actual Rows"], "loops": node["Actual Loops"]}
    if "Relation Name" in node:
        line["table"] = node["Relation Name"]
    return [line] + [x for k in kids for x in flat(k, depth + 1)]


def main(src, figures):
    write = lambda name, d: (figures / name / "data.json").write_text(json.dumps(d, separators=(",", ":")) + "\n")
    write("GuessAndTruth", sweep(src))
    plans = json.load(open(HERE / "plans.json"))
    write("BrokenPlan", {k: {"lines": flat(v["plan"]), "read": v["rows_read"]} for k, v in plans["week"].items()})
    write("OrderTable", plans["sizes"])


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
