"""make_pagelife_fixture.py: run refsim.py watching gcc (cc1) in every row of
the WinPageLists figure and write the test fixture for its page-life view.

Usage: python3 -I make_pagelife_fixture.py traces.json OUT.json

For each row: the full life (state at the end of every pass, run-length
encoded, and the passes with events) of a sample of gcc's pages, every 91st
page, and over all of gcc's pages the number of passes with each event and a
weighted digest of every page's soft- and hard-fault counts.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import refsim  # noqa: E402

SIDE = [(1024, 0), (2048, 0), (2048, 512), (4096, 0)]
LUNCH = [("fifo", False, 5, False), ("prio1", True, 1, False), ("fetch", True, 5, True)]
FLAGS = ["first", "soft", "hard", "trim", "write", "repurpose", "prefetch"]


def summarize(life, pages):
    events, states = life["events"], life["states"]
    counts = {f: 0 for f in FLAGS}
    soft = [0] * pages
    hard = [0] * pages
    for ev in events:
        for page, flags in ev.items():
            for b, f in enumerate(FLAGS):
                if flags >> b & 1:
                    counts[f] += 1
            soft[page] += flags >> 1 & 1
            hard[page] += flags >> 2 & 1
    digest = sum((page + 1) * (soft[page] * 1000 + hard[page]) for page in range(pages))
    sample = {}
    for page in range(0, pages, 91):
        runs = []
        for st in states:
            s = st[page]
            if runs and runs[-1][0] == s:
                runs[-1][1] += 1
            else:
                runs.append([s, 1])
        sample[page] = {"states": runs,
                        "events": [[i, ev[page]] for i, ev in enumerate(events) if page in ev]}
    return {"counts": counts, "digest": digest, "sample": sample}


def main():
    traces = json.load(open(sys.argv[1]))
    gcc, bz, xz = traces["cc1"], traces["bzip2"], traces["xz"]
    out = {"side": [], "lunch": []}
    for frames, cap in SIDE:
        m = None if cap == 0 else cap
        procs = [refsim.Proc(gcc, 5, m), refsim.Proc(bz, 5, m)]
        r = refsim.simulate(procs, refsim.side_by_side(gcc, bz), frames, True, False, watch=0)
        out["side"].append({"frames": frames, "cap": cap, **summarize(r["life"], gcc["pages"])})
    for key, pl, jp, sf in LUNCH:
        procs = [refsim.Proc(gcc, 5, None), refsim.Proc(xz, jp, None)]
        r = refsim.simulate(procs, refsim.after_lunch(gcc, xz, 4), 4096, pl, sf, watch=0)
        out["lunch"].append({"key": key, **summarize(r["life"], gcc["pages"])})
    json.dump(out, open(sys.argv[2], "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
