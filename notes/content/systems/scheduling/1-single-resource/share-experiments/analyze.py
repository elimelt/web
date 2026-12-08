"""Summarize the spinner runs: CPU share against the kernel's weight ratio,
run-slice lengths, and the largest deviation of A's cumulative CPU time from
its weighted share of the CPU time both processes received (lag).

Usage: python3 analyze.py raw/index.json > summary.json
"""
import json, os, statistics, sys

# kernel/sched/core.c (v6.18), sched_prio_to_weight[] for nice 0..19
WEIGHT = [1024, 820, 655, 526, 423, 335, 272, 215, 172, 137,
          110, 87, 70, 56, 45, 36, 29, 23, 18, 15]
SWITCH_NS = 200_000
WARM_NS = 500_000_000  # steady-state lag is measured from 0.5 s on  # gaps at least this long are treated as context switches

def load(path):
    with open(path) as f:
        pid, nice, cpu, n = map(int, f.readline().split())
        gaps = [tuple(map(int, line.split())) for line in f]
    return {"nice": nice, "cpu": cpu, "gaps": gaps}

def service_events(gaps, end):
    """Cumulative running time at each gap boundary: list of (t, S(t))."""
    ev, s, t = [(0, 0)], 0, 0
    for g0, g1 in gaps:
        s += g0 - t
        ev.append((g0, s))
        ev.append((g1, s))
        t = g1
    s += end - t
    ev.append((end, s))
    return ev

def at(ev, t):
    # S(t) by linear walk (ev sorted); piecewise: slope 1 between g1 and next g0
    lo, hi = 0, len(ev) - 1
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if ev[mid][0] <= t: lo = mid
        else: hi = mid - 1
    t0, s0 = ev[lo]
    if lo + 1 < len(ev) and ev[lo + 1][1] > s0:  # running segment
        return s0 + (t - t0)
    return s0

def slices(gaps, end):
    out, t = [], 0
    for g0, g1 in gaps:
        if g1 - g0 >= SWITCH_NS:
            out.append(g0 - t)
            t = g1
    return out[1:]  # first slice starts at an arbitrary point

def main():
    index = json.load(open(sys.argv[1]))
    base = os.path.dirname(sys.argv[1])
    runs = []
    for r in index:
        a = load(os.path.join(base, os.path.basename(r["a"])))
        b = load(os.path.join(base, os.path.basename(r["b"])))
        end = r["ms"] * 1_000_000
        d = r["nice_b"]
        phi = 0.5 if r["sessions"] == "separate" else WEIGHT[0] / (WEIGHT[0] + WEIGHT[d])
        ea, eb = service_events(a["gaps"], end), service_events(b["gaps"], end)
        times = sorted({t for t, _ in ea} | {t for t, _ in eb})
        lag = [at(ea, t) - phi * (at(ea, t) + at(eb, t)) for t in times]
        # steady state: service counted from WARM_NS, after the start-up transient
        a0, b0 = at(ea, WARM_NS), at(eb, WARM_NS)
        lag_ss = [(at(ea, t) - a0) - phi * (at(ea, t) - a0 + at(eb, t) - b0) for t in times if t >= WARM_NS]
        wake = lambda g: (g[0][1] / 1e6) if g and g[0][0] == 0 else 0.0
        sa, sb = slices(a["gaps"], end), slices(b["gaps"], end)
        runs.append({
            "sessions": r["sessions"], "nice_b": d, "rep": r["rep"],
            "share_a": a["cpu"] / (a["cpu"] + b["cpu"]), "expected_a": phi,
            "busy": (a["cpu"] + b["cpu"]) / end,
            "max_abs_lag_ms": max(abs(x) for x in lag) / 1e6,
            "max_abs_lag_ss_ms": max(abs(x) for x in lag_ss) / 1e6,
            "wake_a_ms": wake(a["gaps"]), "wake_b_ms": wake(b["gaps"]),
            "slice_a_median_ms": statistics.median(sa) / 1e6 if sa else None,
            "slice_b_median_ms": statistics.median(sb) / 1e6 if sb else None,
            "slice_a_max_ms": max(sa) / 1e6 if sa else None,
            "switches": len(sa) + len(sb),
            "steal_ticks": r["steal_ticks"],
        })
    groups = {}
    for x in runs:
        groups.setdefault((x["sessions"], x["nice_b"]), []).append(x)
    summary = []
    for (sess, d), xs in sorted(groups.items()):
        sh = [x["share_a"] for x in xs]
        summary.append({
            "sessions": sess, "nice_b": d, "runs": len(xs),
            "expected_a": round(xs[0]["expected_a"], 4),
            "share_a_mean": round(statistics.mean(sh), 4),
            "share_a_min": round(min(sh), 4), "share_a_max": round(max(sh), 4),
            "max_abs_lag_ms_median": round(statistics.median(x["max_abs_lag_ms"] for x in xs), 2),
            "max_abs_lag_ms_max": round(max(x["max_abs_lag_ms"] for x in xs), 2),
            "max_abs_lag_ss_ms_median": round(statistics.median(x["max_abs_lag_ss_ms"] for x in xs), 2),
            "max_abs_lag_ss_ms_max": round(max(x["max_abs_lag_ss_ms"] for x in xs), 2),
            "wake_b_ms_max": round(max(x["wake_b_ms"] for x in xs), 2),
            "slice_a_median_ms": round(statistics.median(x["slice_a_median_ms"] for x in xs), 2),
            "slice_a_max_ms": round(max(x["slice_a_max_ms"] for x in xs), 2),
            "slice_b_median_ms": round(statistics.median(x["slice_b_median_ms"] for x in xs), 2),
            "busy_min": round(min(x["busy"] for x in xs), 4),
        })
    json.dump({"summary": summary, "runs": runs}, sys.stdout, indent=1)

if __name__ == "__main__":
    main()
