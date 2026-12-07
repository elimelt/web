"""Wall-clock time of the pure-Python top-down and direction-optimizing BFS.

    python3 -I bench.py DATA_DIR bench.json SOURCES REPEATS SEED

For each graph, SOURCES sources are drawn with random.Random(SEED); each
(source, algorithm) pair runs REPEATS times, alternating the two algorithms,
with gc.collect() before and the collector disabled during each call. The
minimum over repeats is kept per source.
"""
import gc
import json
import os
import platform
import random
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bfs import direction_optimizing, top_down  # noqa: E402

GRAPHS = ["flights", "github", "facebook", "commits"]


def timed(fn, *args):
    gc.collect()
    gc.disable()
    t = time.perf_counter()
    out = fn(*args)
    dt = time.perf_counter() - t
    gc.enable()
    return dt, out


def main():
    data, out_path, k, reps, seed = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
    print(f"Python {platform.python_version()} on {platform.machine()}, {k} sources x {reps} repeats")
    results = {}
    for key in GRAPHS:
        g = json.load(open(os.path.join(data, f"{key}.json")))
        adj = g["adj"]
        sources = random.Random(seed).sample(range(g["n"]), k)
        rows = []
        for s in sources:
            td_t, do_t = [], []
            for _ in range(reps):
                dt, (dist_td, _, c_td) = timed(top_down, adj, s)
                td_t.append(dt)
                dt, (dist_do, _, c_do, dirs) = timed(direction_optimizing, adj, s)
                do_t.append(dt)
                assert dist_td == dist_do
            rows.append({"source": g["names"][s], "td_ms": min(td_t) * 1e3, "do_ms": min(do_t) * 1e3,
                         "td_checks": c_td, "do_checks": c_do, "bu_levels": dirs.count("bu"),
                         "td_spread": (max(td_t) - min(td_t)) / min(td_t)})
        sp = [r["td_ms"] / r["do_ms"] for r in rows]
        results[key] = {"rows": rows, "speedup": [min(sp), statistics.median(sp), max(sp)],
                        "td_ms_median": statistics.median(r["td_ms"] for r in rows),
                        "do_ms_median": statistics.median(r["do_ms"] for r in rows)}
        print(f"{key}: top-down median {results[key]['td_ms_median']:.2f} ms, direction-optimizing median "
              f"{results[key]['do_ms_median']:.2f} ms; speedup min/median/max = "
              + "/".join(f"{x:.2f}" for x in results[key]["speedup"])
              + f"; worst repeat spread {max(r['td_spread'] for r in rows):.1%}")
        sys.stdout.flush()
    with open(out_path, "w") as fh:
        json.dump(results, fh, indent=1)


if __name__ == "__main__":
    main()
