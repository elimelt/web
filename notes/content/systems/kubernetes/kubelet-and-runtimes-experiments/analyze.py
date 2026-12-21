#!/usr/bin/env python3
"""Joins the harness output (pod-run*.jsonl, cri-run*.jsonl, grace-run*.jsonl) with the kubelet and
containerd log lines (kubelet-p5.txt, containerd-p5.txt) and prints the per-phase statistics quoted
in the note. With --json OUT it also writes the per-pod phase table the figure replays.

  python3 analyze.py DIR              # DIR holds the .jsonl and .txt files
  python3 analyze.py DIR --json pods.json
"""
import calendar, glob, json, os, re, sys
from datetime import datetime

D = sys.argv[1]

def q(xs, p):
    xs = sorted(xs)
    if not xs:
        return float("nan")
    k = (len(xs) - 1) * p
    f = int(k); c = min(f + 1, len(xs) - 1)
    return xs[f] + (xs[c] - xs[f]) * (k - f)

def summary(xs):
    return "p50 %7.1f  p10 %7.1f  p90 %7.1f  min %7.1f  max %7.1f  n=%d" % (q(xs, .5), q(xs, .1), q(xs, .9), min(xs), max(xs), len(xs))

def klog_ns(line):
    # I1221 00:28:03.355195 ... (UTC on this machine; the year comes from the harness, 2026)
    m = re.match(r"[IWE](\d\d)(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{6})", line)
    mo, d, H, M, S, us = (int(x) for x in m.groups())
    return calendar.timegm((2026, mo, d, H, M, S)) * 10**9 + us * 1000

def ctr_ns(line):
    m = re.match(r'time="(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)\.(\d+)Z"', line)
    y, mo, d, H, M, S = (int(x) for x in m.groups()[:6])
    frac = (m.group(7) + "000000000")[:9]
    return calendar.timegm((y, mo, d, H, M, S)) * 10**9 + int(frac)

klines = open(os.path.join(D, "kubelet-p5.txt")).read().splitlines()
clines = open(os.path.join(D, "containerd-p5.txt")).read().splitlines()

adds = []    # (t, name)
pleg = []    # (t, uid, type, cid)
mounts = []  # (t, uid)
orphans = []  # (t, sandbox uid) the kubelet's housekeeping stopped a sandbox it did not create
for l in klines:
    t = klog_ns(l)
    if '"SyncLoop ADD"' in l:
        for name in re.findall(r'"p5/(p5g?-[^"]+)"', l):
            adds.append((t, name))
    elif "SyncLoop (PLEG)" in l:
        m = re.search(r'"ID":"([^"]+)","Type":"(\w+)","Data":"([0-9a-f]+)"', l)
        pleg.append((t, m.group(1), m.group(2), m.group(3)))
    elif "orphaned pod we had not seen before" in l:
        orphans.append((t, re.search(r'podUID="([^"]+)"', l).group(1)))
    elif "MountVolume.SetUp succeeded" in l:
        m = re.search(r"\(UID: \\\"([0-9a-f-]+)\\\"\)", l)
        if m:
            mounts.append((t, m.group(1)))

rps = {}   # uid -> [start, end, sandbox id]
cc = {}    # sandbox id -> [start, end, container id]
sc = {}    # container id -> [start, end]
for l in clines:
    t = ctr_ns(l)
    if "RunPodSandbox for" in l:
        uid = re.search(r'uid:\\"([0-9a-f-]+)\\"', l).group(1)
        r = rps.setdefault(uid, [None, None, None])
        m = re.search(r'returns sandbox id \\"([0-9a-f]{64})', l)
        if m:
            r[1], r[2] = t, m.group(1)
        elif r[0] is None:
            r[0] = t
    elif "CreateContainer within sandbox" in l:
        sb = re.search(r'within sandbox \\"([0-9a-f]{64})', l).group(1)
        r = cc.setdefault(sb, [None, None, None])
        m = re.search(r'returns container id \\"([0-9a-f]{64})', l)
        if m:
            r[1], r[2] = t, m.group(1)
        elif r[0] is None:
            r[0] = t
    elif "StartContainer for" in l:
        cid = re.search(r'StartContainer for \\"([0-9a-f]{64})', l).group(1)
        r = sc.setdefault(cid, [None, None])
        if "returns successfully" in l:
            r[1] = t
        elif r[0] is None:
            r[0] = t

def first_after(events, t0, pred, window=30e9):
    best = None
    for e in events:
        if e[0] >= t0 and e[0] - t0 <= window and pred(e):
            if best is None or e[0] < best[0]:
                best = e
    return best

def load(prefix):
    rows = []
    for f in sorted(glob.glob(os.path.join(D, prefix + "-run*.jsonl"))):
        run = int(re.search(r"run(\d+)", f).group(1))
        for line in open(f):
            r = json.loads(line)
            r["run"] = run
            rows.append(r)
    return rows

MS = 1e6
pods = []
for r in load("pod"):
    t0 = r["t_create_req"]
    uid = r["pod_uid"]
    add = first_after(adds, t0 - 1e6, lambda e: e[1] == r["name"])
    rp = rps.get(uid)
    sb = rp[2] if rp else None
    c = cc.get(sb)
    cid = c[2] if c else None
    s = sc.get(cid)
    pl_start = first_after(pleg, t0, lambda e: e[1] == uid and e[2] == "ContainerStarted" and e[3] == r["container_id"])
    pl_died = first_after(pleg, t0, lambda e: e[1] == uid and e[2] == "ContainerDied" and e[3] == r["container_id"])
    mnt = first_after(mounts, t0, lambda e: e[1] == uid)
    if not (add and rp and rp[0] and rp[1] and c and c[1] and s and s[1] and pl_start and pl_died and mnt) or cid != r["container_id"]:
        print("incomplete", r["run"], r["name"], file=sys.stderr)
        continue
    p = dict(run=r["run"], i=r["i"])
    # start chain, ms since the create request
    p["add"] = (add[0] - t0) / MS                 # API server -> kubelet SyncLoop ADD
    p["mounted"] = (mnt[0] - t0) / MS             # projected token volume set up
    p["sandbox0"] = (rp[0] - t0) / MS             # RunPodSandbox called
    p["sandbox1"] = (rp[1] - t0) / MS             # RunPodSandbox returned (pause container + CNI)
    p["create1"] = (c[1] - t0) / MS               # CreateContainer returned
    p["start1"] = (s[1] - t0) / MS                # StartContainer returned
    p["pleg_start"] = (pl_start[0] - t0) / MS     # PLEG ContainerStarted
    p["running"] = (r["w_running"] - t0) / MS     # watch sees the container running
    p["ready2start"] = (r["w_cond_PodReadyToStartContainers"] - t0) / MS
    # exit chain, ms since the process exited (CRI finished_at)
    fin = r["cri_container_finished"]
    p["exit_pleg"] = (pl_died[0] - fin) / MS      # relist noticed the exit
    p["exit_api"] = (r["w_terminated"] - fin) / MS
    p["exit_succeeded"] = (r["w_phase_Succeeded"] - fin) / MS
    p["delete"] = (r["w_deleted"] - r["t_delete_req"]) / MS
    p["started_to_running"] = (r["w_running"] - r["cri_container_started"]) / MS
    pods.append(p)

def col(k, rows=None):
    return [p[k] for p in (rows or pods)]

def per_run(k):
    return " | ".join("run%d p50 %.1f" % (run, q([p[k] for p in pods if p["run"] == run], .5)) for run in sorted({p["run"] for p in pods}))

print("== pods through the kubelet (%d pods) ==" % len(pods))
d = lambda a, b: [p[b] - p[a] for p in pods]
print("create -> SyncLoop ADD           ", summary(col("add")))
print("ADD -> volume mounted            ", summary(d("add", "mounted")))
print("volume mounted -> RunPodSandbox  ", summary(d("mounted", "sandbox0")))
print("ADD -> RunPodSandbox called      ", summary(d("add", "sandbox0")))
print("RunPodSandbox (kubelet-driven)   ", summary(d("sandbox0", "sandbox1")))
print("runtime work: sandbox..started   ", summary(d("sandbox0", "start1")))
print("sandbox returned -> created      ", summary(d("sandbox1", "create1")))
print("created -> started               ", summary(d("create1", "start1")))
print("started -> PLEG ContainerStarted ", summary(d("start1", "pleg_start")))
print("started -> watch Running         ", summary(d("start1", "running")))
print("CRI started_at -> watch Running  ", summary(col("started_to_running")))
print("create -> watch Running          ", summary(col("running")), per_run("running"))
print("create -> ReadyToStartContainers ", summary(col("ready2start")))
print("exit -> PLEG ContainerDied       ", summary(col("exit_pleg")), per_run("exit_pleg"))
print("exit -> watch terminated         ", summary(col("exit_api")), per_run("exit_api"))
print("PLEG died -> watch terminated    ", summary(d("exit_pleg", "exit_api")))
print("terminated -> phase Succeeded    ", summary(d("exit_api", "exit_succeeded")))
print("delete (container exited)        ", summary(col("delete")))
# uniformity of the relist wait
xs = sorted(col("exit_pleg"))
n = len(xs)
ks = max(max(abs((i + 1) / n - min(max(x / 1000, 0), 1)), abs(i / n - min(max(x / 1000, 0), 1))) for i, x in enumerate(xs))
print("KS distance of exit->PLEG from uniform[0,1000 ms]: %.3f (n=%d, 5%% critical %.3f)" % (ks, n, 1.36 / n ** 0.5))
vol = d("add", "sandbox0")
print("ADD -> sandbox, counts in 300 ms bins:", [sum(1 for v in vol if k * 300 <= v < (k + 1) * 300) for k in range(4)])

cri_all = load("cri")
def interrupted(r):
    # rows from the first run carry no uid; their uid starts p5cri-1-<i>- and the cleanup falls within the trial
    if "error" in r:
        return True
    for t, uid in orphans:
        if r.get("uid") == uid:
            return True
        if "uid" not in r and uid.startswith("p5cri-1-%d-" % r["i"]) and 0 <= t - r["t_start"] <= 3e9:
            return True
    return False
cri = [r for r in cri_all if not interrupted(r)]
if cri_all:
    print("== direct CRI calls (%d trials, %d interrupted by the kubelet's orphan cleanup and excluded) ==" % (len(cri_all), len(cri_all) - len(cri)))
    for v in ("podnet", "hostnet"):
        rows = [r for r in cri if r["variant"] == v]
        for k in ("runpodsandbox_ms", "createcontainer_ms", "startcontainer_ms", "stopcontainer_ms", "removecontainer_ms", "stoppodsandbox_ms", "removepodsandbox_ms"):
            xs = [r[k] for r in rows]
            runs = " | ".join("run%d p50 %.1f" % (run, q([r[k] for r in rows if r["run"] == run], .5)) for run in sorted({r["run"] for r in rows}))
            print("%-8s %-20s %s  %s" % (v, k, summary(xs), runs))
        tot = [r["runpodsandbox_ms"] + r["createcontainer_ms"] + r["startcontainer_ms"] for r in rows]
        print("%-8s %-20s %s" % (v, "sandbox+create+start", summary(tot)))

grace = load("grace")
if grace:
    print("== deleting a running pod (grace 3 s) ==")
    for kind in ("no-handler", "handler"):
        rows = [r for r in grace if r["kind"] == kind and "w_deleted" in r]
        xs = [(r["w_deleted"] - r["t_delete_req"]) / MS for r in rows]
        runs = " | ".join("run%d p50 %.1f" % (run, q([(r["w_deleted"] - r["t_delete_req"]) / MS for r in rows if r["run"] == run], .5)) for run in sorted({r["run"] for r in rows}))
        print("%-10s delete -> gone %s  %s" % (kind, summary(xs), runs))
        ys = [(r["w_phase_Succeeded"] if "w_phase_Succeeded" in r else r.get("w_phase_Failed", 0)) for r in rows]
        zs = [(y - r["t_delete_req"]) / MS for y, r in zip(ys, rows) if y]
        if zs:
            print("%-10s delete -> terminal phase %s" % (kind, summary(zs)))

if "--json" in sys.argv:
    out = sys.argv[sys.argv.index("--json") + 1]
    keys = ["run", "i", "add", "mounted", "sandbox0", "sandbox1", "create1", "start1", "pleg_start", "running", "exit_pleg", "exit_api"]
    json.dump({"keys": keys, "rows": [[round(p[k], 1) if isinstance(p[k], float) else p[k] for k in keys] for p in pods]}, open(out, "w"), separators=(",", ":"))
    print("wrote", out, len(pods), "pods")
