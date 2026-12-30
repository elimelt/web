"""Turns every sample of mlp_bench into the time of one turn of the loop,
a step in each of k lists, and counts slots from it. Standard library only.

    python3 turns.py [figure's data.json]

Writes turns.json: per page size and list count the median, lowest and highest
turn in ns, and for each run (process) the counts the note quotes.
"""
import json
import sys
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent


def samples(name):
    """{(pages, process): {lists: [ns per step]}}; lists = 0 is the loop without lists."""
    out, process, pages = {}, None, None
    for line in (HERE.parent / name).read_text().splitlines():
        if line.startswith("process="):
            process = int(line.split()[0].split("=")[1])
        elif line.startswith("pages="):
            pages = line.split("=")[1]
        elif process and line[:1].isdigit() and line.count(",") == 3:
            _, k, _, ns = line.split(",")
            out.setdefault((pages, process), {}).setdefault(int(k), []).append(float(ns))
    return out


def counts(runs):
    """Slots = length of a turn while it is flat / time per line once it is full."""
    step = {k: median(v) for k, v in runs.items()}
    full = median(t for k, t in step.items() if k >= 18)
    flat = median(k * t for k, t in step.items() if 2 <= k <= 8)
    return {
        "one_list": round(step[1], 1),
        "flat": round(flat, 1),
        "full": round(full, 2),
        "slots_from_flat": round(flat / full, 2),
        "slots_from_one_list": round(step[1] / full, 2),
        "slots_from_12_lists": round(12 * step[12] / full, 2),
    }


def main():
    result, figure = {}, {}
    for name in ("mlp_bench-results.txt", "mlp_bench-results-pass1.txt"):
        runs = samples(name)
        for pages in ("2m", "4k"):
            pooled = {}
            for (p, _), by_k in runs.items():
                if p == pages:
                    for k, v in by_k.items():
                        pooled.setdefault(k, []).extend(v)
            turns = [[k, *(round(k * f(v), 1) for f in (median, min, max))] for k, v in sorted(pooled.items()) if k]
            result.setdefault(name, {})[pages] = {
                "all": counts(pooled),
                "each_run": [counts(v) for (p, _), v in sorted(runs.items()) if p == pages],
                "turns": turns,
            }
            if name == "mlp_bench-results.txt":
                figure[pages] = turns
    (HERE / "turns.json").write_text(json.dumps(result, indent=1) + "\n")
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(json.dumps(figure) + "\n")
    for name, by in result.items():
        for pages, r in by.items():
            print(name, pages, "all:", r["all"])
            for one in r["each_run"]:
                print("   run:", one)


main()
