"""make_fixture.py: run refsim.py on the figure's traces and write the test fixture.

Usage: python3 -I make_fixture.py traces.json OUT.json
The cases are the figure's settings: the side-by-side scenario over the memory
sizes and working set maxima its sliders offer (a subset), and the after-lunch
scenario in its three standby-list configurations.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import refsim  # noqa: E402

SIDE_FRAMES = [1024, 1536, 2048, 3072, 4096]
SIDE_CAPS = [0, 512, 256]
LUNCH_FRAMES = 4096
LUNCH_GAP = 4
LUNCH = [("fifo", False, 5, False), ("prio1", True, 1, False), ("fetch", True, 5, True)]


def run(traces, scenario, a, b, frames, prio_lists, superfetch, prio, wsmax, gap=0):
    ta, tb = traces[a], traces[b]
    procs = [refsim.Proc(ta, prio[0], wsmax[0]), refsim.Proc(tb, prio[1], wsmax[1])]
    passes = refsim.side_by_side(ta, tb) if scenario == "side" else refsim.after_lunch(ta, tb, gap)
    return refsim.simulate(procs, passes, frames, prio_lists, superfetch)


def main():
    traces = json.load(open(sys.argv[1]))
    out = {"digest": {}, "side": [], "lunch": []}
    for name, t in traces.items():
        n = sum(len(e) for e in t["epochs"])
        out["digest"][name] = {"pages": t["pages"], "epochs": len(t["epochs"]), "entries": n,
                               "idsum": sum(sum(e) for e in t["epochs"]),
                               "writes": sum(sum(w) for w in t["writes"]), "code": sum(t["code"])}
    for frames in SIDE_FRAMES:
        for cap in SIDE_CAPS:
            m = None if cap == 0 else cap
            r = run(traces, "side", "cc1", "bzip2", frames, True, False, [5, 5], [m, m])
            out["side"].append({"frames": frames, "cap": cap, "phases": r["phases"], "writes": r["writes"],
                                "repurposed": r["repurposed"], "snaps": r["snaps"]})
    for key, pl, jp, sf in LUNCH:
        r = run(traces, "lunch", "cc1", "xz", LUNCH_FRAMES, pl, sf, [5, jp], [None, None], LUNCH_GAP)
        out["lunch"].append({"key": key, "frames": LUNCH_FRAMES, "phases": r["phases"], "writes": r["writes"],
                             "prefetched": r["prefetched"], "repurposed": r["repurposed"], "snaps": r["snaps"]})
    json.dump(out, open(sys.argv[2], "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
