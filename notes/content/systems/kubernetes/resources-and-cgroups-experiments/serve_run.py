#!/usr/bin/env python3
"""Open-loop server (serve.c, 8 workers, 5 ms of CPU per request) under the same average
capacity, 2 CPUs, enforced four ways: CFS quota with a 100 ms period, CFS quota with a 10 ms
period, quota plus 100 ms burst, and a 2-CPU cpuset with no quota; plus no limit (4 CPUs).
One JSON line per (config, load, seed) with response-time quantiles and cpu.stat deltas."""
import json, subprocess, sys
CG = "/sys/fs/cgroup/cpu/k8sserve"
def rd(p): return {l.split()[0]: int(l.split()[1]) for l in open(p)}
def setcg(quota, period, burst):
    import os
    if not os.path.isdir(CG): os.mkdir(CG)
    open(f"{CG}/cpu.cfs_burst_us","w").write("0"); open(f"{CG}/cpu.cfs_quota_us","w").write("-1")
    open(f"{CG}/cpu.cfs_period_us","w").write(str(period)); open(f"{CG}/cpu.cfs_quota_us","w").write(str(quota))
    open(f"{CG}/cpu.cfs_burst_us","w").write(str(burst))
configs = [("nolimit", -1, 100000, 0, None), ("quota-100ms", 200000, 100000, 0, None),
           ("quota-10ms", 20000, 10000, 0, None), ("quota-100ms-burst", 200000, 100000, 100000, None),
           ("cpuset-2", -1, 100000, 0, "0,1")]
SVC, NW, DUR = 5, 8, 15
out = open(sys.argv[1], "a")
for seed in (1, 2, 3):
    for rho in (0.5, 0.8):
        rate = rho * 2 * 1000 / SVC
        for name, quota, period, burst, cpus in configs:
            setcg(quota, period, burst)
            s0 = rd(f"{CG}/cpu.stat")
            cmd = f"echo $$ > {CG}/tasks && exec " + (f"taskset -c {cpus} " if cpus else "") + f"./serve {NW} {SVC} {rate} {DUR} {seed}"
            p = subprocess.run(["sh", "-c", cmd], capture_output=True, text=True, check=True)
            s1 = rd(f"{CG}/cpu.stat")
            xs = sorted(float(l) for l in p.stdout.split())
            q = lambda f: round(xs[min(len(xs)-1, int(f*len(xs)))], 3)
            rec = dict(config=name, rho=rho, rate=rate, seed=seed, n=len(xs), mean=round(sum(xs)/len(xs), 3),
                       p50=q(.5), p90=q(.9), p99=q(.99), p999=q(.999), max=round(xs[-1], 3),
                       stat={k: s1[k]-s0.get(k, 0) for k in s1})
            out.write(json.dumps(rec)+"\n"); out.flush()
            print(name, rho, seed, rec["p50"], rec["p99"], rec["stat"].get("nr_throttled"), file=sys.stderr)
