#!/usr/bin/env python3
"""Summarizes run_bench.sh output (one or more sessions) and the traced runs.

  python3 summarize.py results-1.jsonl [results-2.jsonl ...] [--traces figure_fixtures.json] > summary.json

For each configuration, per session and pooled over sessions: median, minimum and maximum over the runs.
"""
import json
import statistics
import sys


def stats(xs):
    return {"n": len(xs), "median": round(statistics.median(xs), 3), "min": round(min(xs), 3), "max": round(max(xs), 3)}


def key(r):
    t = r["test"]
    if t == "syscall":
        return "syscall getppid (ns)", r["ns_per_op"]
    if t in ("pipe", "pipe_awake"):
        where = "same CPU" if r["cpu_a"] == r["cpu_b"] else "two CPUs"
        extra = ", SCHED_IDLE spinners" if t == "pipe_awake" else ""
        plural = {"thread": "threads", "process": "processes"}[r["kind"]]
        return f"pipe round trip, {plural}, {where}{extra} (ns)", r["ns_per_round_trip"]
    if t == "create":
        return f"create+reap {r['kind']} (us)", r["us_per_op"]
    if t == "blockzero":
        return f"blockzero {r['mib']} MiB, {r['threads']} thread(s) (ms)", r["ms"]
    if t == "stack_rss":
        return "idle thread VmRSS (KiB)", r["vmrss_kib_per_thread"]
    return None, None


def main():
    args = sys.argv[1:]
    traces = None
    if "--traces" in args:
        i = args.index("--traces")
        traces = args[i + 1]
        args = args[:i] + args[i + 2:]
    out = {"sessions": [], "pooled": {}}
    pooled = {}
    for path in args:
        groups = {}
        extra = {}
        for line in open(path):
            r = json.loads(line)
            k, v = key(r)
            if k:
                groups.setdefault(k, []).append(v)
                pooled.setdefault(k, []).append(v)
            if r["test"] == "stack_rss":
                extra = {k2: r[k2] for k2 in ("default_stack_kib", "guard_kib", "vmsize_kib_per_thread")}
        out["sessions"].append({"file": path.split("/")[-1], "results": {k: stats(v) for k, v in groups.items()}, "stack": extra})
    out["pooled"] = {k: stats(v) for k, v in pooled.items()}
    if traces:
        fx = json.load(open(traces))
        tr = {}
        for scen, f in fx.items():
            lat = [w["us"] for r in f["runs"] for w in r["wake"] if w["th"] in ("main", "B")]
            remote = [w["us"] for r in f["runs"] for w in r["wake"] if w["remote"]]
            local = [w["us"] for r in f["runs"] for w in r["wake"] if not w["remote"]]
            tr[scen] = {
                "runs": len(f["runs"]),
                "kept_run": f["kept_run"],
                "duration_us": stats([r["end"] for r in f["runs"]]),
                "wake_to_run_us_remote": stats(remote) if remote else None,
                "wake_to_run_us_local": stats(local) if local else None,
            }
        out["traces"] = tr
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
