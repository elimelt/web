"""Per-pod startup timeline from run_startup.py output: watch receipt times plus kubelet and containerd log lines.

Usage: python3 analyze_startup.py RAWDIR OUT.json
For each pod: created (watch ADDED), bound (spec.nodeName set), kubelet ADD (SyncLoop ADD), volume mounted
(MountVolume.SetUp succeeded for the service-account token volume), sandbox requested and returned
(containerd RunPodSandbox), container created and started (CreateContainer, StartContainer returns), PLEG saw the
container start, and Ready visible in the API (watch). All clocks are this VM's CLOCK_REALTIME.
"""
import datetime as dt, glob, json, os, re, statistics, sys

STAGES = [("created", "bound", "schedule and bind"), ("bound", "kubelet_add", "watch to kubelet"),
          ("kubelet_add", "volume", "mount token volume"), ("volume", "sandbox_req", "pod worker to CRI"),
          ("sandbox_req", "sandbox_ret", "RunPodSandbox"), ("sandbox_ret", "started", "create and start container"),
          ("started", "ready", "status back to API")]


def klog_ts(line, year=2026):
    m = re.match(r"[IWE](\d\d)(\d\d) (\d\d):(\d\d):(\d\d)\.(\d+)", line)
    mo, d, H, M, S, frac = m.groups()
    t = dt.datetime(year, int(mo), int(d), int(H), int(M), int(S), tzinfo=dt.timezone.utc).timestamp()
    return t + int(frac) / 10 ** len(frac)


def ctr_ts(line):
    m = re.match(r'time="([^"]+)"', line)
    s = m.group(1)
    base, frac = s[:19], s[20:-1]
    return dt.datetime.strptime(base, "%Y-%m-%dT%H:%M:%S").replace(tzinfo=dt.timezone.utc).timestamp() + int(frac) / 10 ** len(frac)


def pct(xs, q):
    xs = sorted(xs)
    k = (len(xs) - 1) * q
    f = int(k)
    return xs[f] + (xs[min(f + 1, len(xs) - 1)] - xs[f]) * (k - f)


def run(rawdir, i):
    rows = [json.loads(l) for l in open(f"{rawdir}/startup-{i}.jsonl")]
    pods = {}
    for r in sorted((r for r in rows if r.get("res") == "pods"), key=lambda r: int(r["obj"]["metadata"]["resourceVersion"])):
        o = r["obj"]; n = o["metadata"]["name"]; t = r["t_ns"] / 1e9
        p = pods.setdefault(n, {"uid": o["metadata"]["uid"]})
        if r["type"] == "ADDED":
            p["created"] = t
        if o["spec"].get("nodeName") and "bound" not in p:
            p["bound"] = t
        conds = {c["type"]: c["status"] for c in o.get("status", {}).get("conditions", [])}
        if conds.get("Ready") == "True" and "ready" not in p:
            p["ready"] = t
    uid2name = {p["uid"]: n for n, p in pods.items()}
    for l in open(f"{rawdir}/startup-{i}.kubelet.txt"):
        if not l.strip():
            continue
        if '"SyncLoop ADD"' in l:
            for n in re.findall(r'"p1/([^"]+)"', l):
                if n in pods:
                    pods[n].setdefault("kubelet_add", klog_ts(l))
        elif "MountVolume.SetUp succeeded" in l and "kube-api-access" in l:
            m = re.search(r'UID: \\"([0-9a-f-]+)\\"', l) or re.search(r'UID: "([0-9a-f-]+)"', l)
            if m and m.group(1) in uid2name:
                pods[uid2name[m.group(1)]].setdefault("volume", klog_ts(l))
        elif '"SyncLoop (PLEG): event for pod"' in l and "ContainerStarted" in l:
            m = re.search(r'pod="p1/([^"]+)".*"Data":"([0-9a-f]+)"', l)
            if m and m.group(1) in pods:
                pods[m.group(1)].setdefault("pleg_events", []).append((klog_ts(l), m.group(2)))
    sid2name, cid2name = {}, {}
    for l in open(f"{rawdir}/startup-{i}.containerd.txt"):
        if not l.strip():
            continue
        m = re.search(r'RunPodSandbox for name:\\"([^"\\]+)\\" uid:\\"([0-9a-f-]+)\\" namespace:\\"p1\\"(.*)', l)
        if m and m.group(1) in pods:
            n = m.group(1)
            m2 = re.search(r'returns sandbox id \\"([0-9a-f]+)', m.group(3))
            if m2:
                pods[n]["sandbox_ret"] = ctr_ts(l); sid2name[m2.group(1)] = n
            else:
                pods[n].setdefault("sandbox_req", ctr_ts(l))
            continue
        m = re.search(r'CreateContainer within sandbox \\"([0-9a-f]+)\\".*returns container id \\"([0-9a-f]+)', l)
        if m and m.group(1) in sid2name:
            cid2name[m.group(2)] = sid2name[m.group(1)]; pods[sid2name[m.group(1)]]["created_ctr"] = ctr_ts(l)
            continue
        m = re.search(r'StartContainer for \\"([0-9a-f]+)\\" returns successfully', l)
        if m and m.group(1) in cid2name:
            pods[cid2name[m.group(1)]]["started"] = ctr_ts(l)
    for n, p in pods.items():
        for t, cid in p.pop("pleg_events", []):
            if cid2name.get(cid) == n:
                p.setdefault("pleg", t)
    return pods


def main(rawdir, out):
    runs = sorted(int(re.search(r"startup-(\d+)\.jsonl", f).group(1)) for f in glob.glob(f"{rawdir}/startup-*.jsonl"))
    allpods, per_run = [], []
    for i in runs:
        pods = run(rawdir, i)
        keys = ["created", "bound", "kubelet_add", "volume", "sandbox_req", "sandbox_ret", "created_ctr", "started", "pleg", "ready"]
        complete = [p for p in pods.values() if all(k in p for k in keys)]
        t0 = min(p["created"] for p in pods.values())
        e2e = max(p["ready"] for p in complete) - t0
        stages = {lab: [1000 * (p[b] - p[a]) for p in complete] for a, b, lab in STAGES}
        per_run.append({"run": i, "pods": len(pods), "complete": len(complete), "deployment_e2e_ms": round(1000 * e2e, 1),
                        "create_span_ms": round(1000 * (max(p["created"] for p in complete) - t0), 1),
                        "pod_e2e_median_ms": round(statistics.median(1000 * (p["ready"] - p["created"]) for p in complete), 1),
                        "stage_median_ms": {k: round(statistics.median(v), 1) for k, v in stages.items()}})
        for n, p in pods.items():
            allpods.append({"run": i, "pod": n, **{k: round(1000 * (p[k] - t0), 2) for k in keys if k in p}})
    summary = {}
    for a, b, lab in STAGES + [("created", "ready", "pod end to end")]:
        xs = [p[b] - p[a] for p in allpods if a in p and b in p]
        summary[lab] = {"n": len(xs), "p10": round(pct(xs, .1), 1), "median": round(pct(xs, .5), 1), "p90": round(pct(xs, .9), 1), "max": round(max(xs), 1)}
    res = {"per_run": per_run, "summary_ms": summary, "pods": allpods}
    json.dump(res, open(out, "w"), separators=(",", ":"))
    print(json.dumps({"per_run": per_run, "summary_ms": summary}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
