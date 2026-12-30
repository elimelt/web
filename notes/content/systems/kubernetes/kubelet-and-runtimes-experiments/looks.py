#!/usr/bin/env python3
"""When does this kubelet look at the node, and which delays are waits for a look?

  python3 looks.py data ../vms-and-sandboxes-experiments      prints every number the text adds to analyze.py's
  python3 looks.py data ../vms-and-sandboxes-experiments --json F   also writes the recordings the figures draw
"""
import calendar, json, os, re, statistics as st, sys

D, VMS = sys.argv[1], sys.argv[2]
MS = 1e6
PERIOD = 1003.3  # ms, fitted below


def klog_ns(line):
    mo, d, h, m, s, us = map(int, re.match(r"[IWE](\d\d)(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{6})", line).groups())
    return calendar.timegm((2026, mo, d, h, m, s)) * 10**9 + us * 1000


def rows(name, n=(1, 2, 3)):
    return [json.loads(line) for i in n for line in open(os.path.join(D, "%s-run%d.jsonl" % (name, i)))]


def pct(xs, p):
    xs = sorted(xs)
    k = (len(xs) - 1) * p
    f = int(k)
    return xs[f] + (xs[min(f + 1, len(xs) - 1)] - xs[f]) * (k - f)


def show(name, xs):
    print("%-46s median %7.1f  p10 %7.1f  p90 %7.1f  min %7.1f  max %7.1f  n=%d" % (name, st.median(xs), pct(xs, .1), pct(xs, .9), min(xs), max(xs), len(xs)))


# ContainerDied is logged a few ms after the relist that saw it began.
died = {}
for line in open(os.path.join(D, "kubelet-p5.txt")):
    m = re.search(r'"Type":"ContainerDied","Data":"([0-9a-f]+)"', line)
    if m:
        died.setdefault(m[1], klog_ns(line))
sightings = sorted(set(died.values()))

print("== the looks: is every ContainerDied on one grid? ==")
gaps = [(b - a) / MS for a, b in zip(sightings, sightings[1:]) if 500 < (b - a) / MS < 8000]
period = st.median(g / round(g / 1000) for g in gaps)
err = [abs(g - round(g / period) * period) for g in gaps]
print("%d sightings, period %.1f ms; next sighting predicted from the last, off by: median %.1f p90 %.1f max %.1f ms (n=%d)"
      % (len(sightings), period, st.median(err), pct(err, .9), max(err), len(err)))

pods = json.load(open(os.path.join(D, "..", "pods.json")))
pods = [dict(zip(pods["keys"], r)) for r in pods["rows"]]
print("== the token volume: ADD to mounted, per run (one uniform wait of 100 ms has a standard deviation of 28.9) ==")
for run in (1, 2, 3):
    xs = [p["mounted"] - p["add"] for p in pods if p["run"] == run]
    print("run %d: min %.0f max %.0f sd %.1f" % (run, min(xs), max(xs), st.stdev(xs)))

print("== with and without the token volume (30 runc pods each, vms-and-sandboxes-experiments) ==")
for f in ("startup-seq", "startup-notoken"):
    rs = [json.loads(line) for line in open(os.path.join(VMS, f + ".jsonl"))]
    rs = [r for r in rs if r["runtime"] == "runc"]
    show(f + " create -> RunPodSandbox", [r["sandbox_start"] * 1000 for r in rs])
    show(f + " create -> Ready", [r["ready"] * 1000 for r in rs])

print("== deleting ==")
runs = rows("pod")
show("exited pod: last look -> delete request", [(r["t_delete_req"] - died[r["container_id"]]) / MS for r in runs])
show("exited pod: delete -> gone", [(r["w_deleted"] - r["t_delete_req"]) / MS for r in runs])
show("exited pod: sandbox seen dead -> gone", [(r["w_deleted"] - died[r["sandbox_id"]]) / MS for r in runs])
grace = rows("grace")
polled = 0
for kind in ("handler", "no-handler"):
    g = [r for r in grace if r["kind"] == kind]
    for r in g:
        r["phase"] = r.get("w_phase_Succeeded") or r.get("w_phase_Failed")
    show(kind + ": delete -> phase", [(r["phase"] - r["t_delete_req"]) / MS for r in g])
    show(kind + ": delete -> gone", [(r["w_deleted"] - r["t_delete_req"]) / MS for r in g])
    show(kind + ": phase -> gone", [(r["w_deleted"] - r["phase"]) / MS for r in g])
    polled += sum(300 < (r["w_deleted"] - died[r["sandbox_id"]]) / MS < 330 for r in g)
print("running pods gone 300 to 330 ms after the look that saw the sandbox dead (one volume poll): %d of %d" % (polled, len(grace)))

if "--json" in sys.argv:
    ms = lambda t, t0: round((t - t0) / MS, 1)

    def ending(r, end_of_stop):
        """A deletion on the kubelet's grid: ms from the delete request."""
        t0, seen = r["t_delete_req"], died[r["sandbox_id"]]
        looks = [round((seen - t0) / MS - k * PERIOD, 1) for k in range(6)]
        return {"looks": sorted(x for x in looks if x > -700), "stopped": ms(end_of_stop, t0), "gone": ms(r["w_deleted"], t0)}

    a = next(r for r in runs if r["name"] == "p5-r1-02")
    pick = lambda kind, n, i: next(r for r in rows("grace", (n,)) if r["kind"] == kind and r["i"] == i)
    phase = lambda r: r.get("w_phase_Succeeded") or r.get("w_phase_Failed")
    b, c = pick("handler", 2, 3), pick("no-handler", 1, 0)
    out = {
        "period": PERIOD,
        "noticed": [p["exit_pleg"] for p in pods],
        "sightings": [round((t - sightings[0]) / MS, 1) for t in sightings],
        "endings": {"exited": ending(a, phase(a)), "handles": ending(b, phase(b)), "ignores": ending(c, phase(c))},
    }
    f = sys.argv[sys.argv.index("--json") + 1]
    json.dump(out, open(f, "w"), separators=(",", ":"))
    print("wrote", f)
