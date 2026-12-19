#!/usr/bin/env python3
"""Run burst under CFS bandwidth limits in a cgroup v1 cpu controller.
Writes one JSON line per (config, seed) with every request's wall time and cpu.stat deltas."""
import json, os, subprocess, sys
CG = "/sys/fs/cgroup/cpu"
def rd(p):
    return {l.split()[0]: int(l.split()[1]) for l in open(p)}
configs = []
for T in (1, 2, 4):
    configs.append(dict(name=f"nolimit-T{T}", T=T, quota=-1, period=100000, burst=0))
    for cpus in (0.5, 1, 2):
        configs.append(dict(name=f"lim{cpus}-T{T}", T=T, quota=int(cpus*100000), period=100000, burst=0))
# period and burst variants at limit 1 CPU, 4 threads
configs += [
    dict(name="lim1-T4-p10ms", T=4, quota=10000, period=10000, burst=0),
    dict(name="lim1-T4-p20ms", T=4, quota=20000, period=20000, burst=0),
    dict(name="lim1-T4-p50ms", T=4, quota=50000, period=50000, burst=0),
    dict(name="lim1-T4-burst100ms", T=4, quota=100000, period=100000, burst=100000),
]
W, R, GAP = int(os.environ.get("W", 30)), int(os.environ.get("R", 30)), 100
out = open(sys.argv[1], "a")
for seed in (1, 2, 3):
    for c in configs:
        path = f"{CG}/k8sexp"
        if not os.path.isdir(path): os.mkdir(path)
        open(f"{path}/cpu.cfs_burst_us", "w").write("0")
        open(f"{path}/cpu.cfs_quota_us", "w").write("-1")
        open(f"{path}/cpu.cfs_period_us", "w").write(str(c["period"]))
        open(f"{path}/cpu.cfs_quota_us", "w").write(str(c["quota"]))
        open(f"{path}/cpu.cfs_burst_us", "w").write(str(c["burst"]))
        s0 = rd(f"{path}/cpu.stat")
        p = subprocess.run(["sh", "-c", f"echo $$ > {path}/tasks && exec ./burst {c['T']} {W} {R} {GAP} {seed}"],
                           capture_output=True, text=True, check=True)
        s1 = rd(f"{path}/cpu.stat")
        walls = [json.loads(l)["wall_ms"] for l in p.stdout.split("\n") if l]
        rec = dict(c, W_ms=W, seed=seed, walls_ms=walls, stat={k: s1[k]-s0.get(k, 0) for k in s1})
        out.write(json.dumps(rec) + "\n"); out.flush()
        print(c["name"], seed, sorted(walls)[len(walls)//2], max(walls), rec["stat"].get("nr_throttled"), file=sys.stderr)
