#!/usr/bin/env python3
"""Summaries of every result file in this folder, printed as the tables the
note quotes.

  python3 analyze.py            (run in this folder; writes nothing)

Startup: per runtime and condition, the median and p10-p90 over all pods of
create-to-Ready and of each phase (POST until RunPodSandbox starts, which
holds scheduling, kubelet admission and the volume wait,
RunPodSandbox, CreateContainer, StartContainer, after StartContainer until
the watch saw Ready), plus the median of the three per-run medians.
Syscalls: per operation, the median over runs of each run's median of 5
repetitions, and the min-max of the run medians.
Memory: per runtime and pods-per-batch, the median over pods of PSS by role.
"""
import collections
import json
import os
import statistics as st


def q(xs, p):
    xs = sorted(xs)
    i = (len(xs) - 1) * p
    lo, hi = int(i), min(int(i) + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo)


def load(name):
    return [json.loads(l) for l in open(name)] if os.path.exists(name) else []


def startup(name):
    recs = load(name)
    if not recs:
        return
    print(f"\n### {name}: create to Ready, ms (n pods; median [p10-p90]; per-run medians)")
    phases = [
        ("ready", lambda r: r["ready"]),
        # the watch is opened after the POST returns, so its first event (the
        # binding) is seen late; phases are timed from containerd's log instead
        ("POST to RunPodSandbox", lambda r: r["sandbox_start"]),
        ("RunPodSandbox", lambda r: r["sandbox_end"] - r["sandbox_start"]),
        ("CreateContainer", lambda r: r["create_end"] - r["create_start"]),
        ("StartContainer", lambda r: r["start_end"] - r["start_start"]),
        ("after start until Ready seen", lambda r: r["ready"] - r["start_end"]),
    ]
    for rt in ("runc", "gvisor"):
        rs = [r for r in recs if r["runtime"] == rt]
        if not rs:
            continue
        print(f"  {rt} (n={len(rs)})")
        for label, f in phases:
            try:
                xs = [1000 * f(r) for r in rs]
            except KeyError:
                continue
            runs = sorted({r["run"] for r in rs})
            per = [st.median([1000 * f(r) for r in rs if r["run"] == k]) for k in runs]
            print(f"    {label:30s} {st.median(xs):7.1f} [{q(xs, .1):6.1f}-{q(xs, .9):6.1f}]  runs " + " ".join(f"{v:.1f}" for v in per))


def syscalls(name, title):
    recs = load(name)
    if not recs:
        return
    print(f"\n### {title} ({name}): ns per op, median of run medians [min-max of run medians]")
    by = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in recs:
        by[(r["runtime"], r["op"])][r["run"]].append(r["ns"])
    rts = list(dict.fromkeys(r["runtime"] for r in recs))
    ops = list(dict.fromkeys(r["op"] for r in recs))
    print("  " + f"{'op':26s}" + "".join(f"{rt:>28s}" for rt in rts))
    for op in ops:
        cells = []
        for rt in rts:
            runs = by.get((rt, op))
            if not runs:
                cells.append(f"{'':>28s}")
                continue
            meds = [st.median(v) for v in runs.values()]
            cells.append(f"{st.median(meds):10.1f} [{min(meds):7.1f}-{max(meds):7.1f}]".rjust(28))
        print(f"  {op:26s}" + "".join(cells))


def memory(name):
    recs = load(name)
    if not recs:
        return
    print(f"\n### {name}: per pod, KiB (median over pods)")
    for (rt, k) in sorted({(r["runtime"], r["k"]) for r in recs}):
        rs = [r for r in recs if r["runtime"] == rt and r["k"] == k]
        roles = collections.defaultdict(list)
        tot_pss, tot_rss, cg, incg, outcg = [], [], [], [], []
        for r in rs:
            agg = collections.defaultdict(lambda: [0, 0, 0])
            for p in r["procs"]:
                # memory.py before a fix classified fd-parking (empty cmdline) by comm
                a = agg["fd-parking" if p["role"].startswith("other:runsc-fd-park") else p["role"]]
                a[0] += p["Pss"]
                a[1] += p["Rss"]
                a[2] += 1
            for role, (pss, rss, n) in agg.items():
                roles[role].append((pss, rss, n))
            tot_pss.append(sum(p["Pss"] for p in r["procs"]))
            tot_rss.append(sum(p["Rss"] for p in r["procs"]))
            incg.append(sum(p["Pss"] for p in r["procs"] if p["in_pod_cgroup"]))
            outcg.append(sum(p["Pss"] for p in r["procs"] if not p["in_pod_cgroup"]))
            cg.append(r["cgroup_usage"] / 1024)
        print(f"  {rt} k={k} (n={len(rs)} pods): PSS total {st.median(tot_pss):.0f} [{min(tot_pss)}-{max(tot_pss)}], "
              f"RSS total {st.median(tot_rss):.0f}, PSS in pod cgroup {st.median(incg):.0f}, outside {st.median(outcg):.0f}, "
              f"pod cgroup usage {st.median(cg):.0f} [{min(cg):.0f}-{max(cg):.0f}]")
        for role, v in sorted(roles.items()):
            print(f"      {role:14s} procs {st.median([x[2] for x in v]):4.0f}  PSS {st.median([x[0] for x in v]):7.0f}  RSS {st.median([x[1] for x in v]):7.0f}")


if __name__ == "__main__":
    for f in ("startup-seq.jsonl", "startup-notoken.jsonl", "startup-burst.jsonl"):
        startup(f)
    syscalls("syscalls.jsonl", "bench.c in pods")
    syscalls("variants.jsonl", "bench.c outside Kubernetes")
    memory("memory.jsonl")
