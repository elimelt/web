#!/usr/bin/env python3
"""Time runc create / start / kill+wait / delete for a static pause container.
Variants change only the namespace set in config.json. One JSON line per container."""
import json, os, shutil, subprocess, sys, time
base = json.load(open("bundle/config.json"))
def variant(name):
    c = json.loads(json.dumps(base))
    ns = c["linux"]["namespaces"]
    if name in ("cgroupns", "userns"): ns.append({"type": "cgroup"})
    if name == "userns":
        ns.append({"type": "user"})
        c["linux"]["uidMappings"] = [{"containerID": 0, "hostID": 100000, "size": 65536}]
        c["linux"]["gidMappings"] = [{"containerID": 0, "hostID": 100000, "size": 65536}]
    c["root"]["path"] = os.path.abspath("bundle/rootfs")
    return c
def t(cmd):
    t0 = time.perf_counter(); subprocess.run(cmd, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); return (time.perf_counter()-t0)*1e3
out = open(sys.argv[1], "a"); N = int(os.environ.get("N", 40))
for seed in (1, 2, 3):
    for v in ("base", "cgroupns", "userns"):
        d = f"/tmp/runc-{v}"; shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
        json.dump(variant(v), open(f"{d}/config.json", "w"))
        for i in range(N):
            cid = f"x{seed}{v}{i}"
            r = dict(variant=v, seed=seed, i=i)
            r["create_ms"] = t(["runc", "create", "--bundle", d, cid])
            r["start_ms"] = t(["runc", "start", cid])
            t0 = time.perf_counter()
            subprocess.run(["runc", "kill", cid, "TERM"], check=True)
            while json.loads(subprocess.run(["runc", "state", cid], capture_output=True, text=True).stdout)["status"] != "stopped":
                time.sleep(0.001)
            r["stop_ms"] = (time.perf_counter()-t0)*1e3
            r["delete_ms"] = t(["runc", "delete", cid])
            out.write(json.dumps(r)+"\n")
        out.flush(); print(seed, v, file=sys.stderr)
