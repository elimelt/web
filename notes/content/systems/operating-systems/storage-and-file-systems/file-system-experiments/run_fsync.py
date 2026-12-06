#!/usr/bin/env python3
"""Drive fsyncbench over ext4 journal modes on a loop device, plus the root fs.
Run as: flock /tmp/claude-0/locks/bench.lock taskset -c 2,3 python3 run_fsync.py OUT.json"""
import json, os, subprocess, sys, glob, time
H = os.path.dirname(os.path.abspath(__file__))
S = os.path.dirname(H)
MNT = f"{S}/mnt"
REPS, N = 5, 2000
OPS = [("append", "fsync"), ("append", "fdatasync"), ("overwrite", "fdatasync"), ("overwrite", "fsync"), ("append", "none")]
def sh(c): return subprocess.run(c, shell=True, check=True, capture_output=True, text=True).stdout
def dev_of(img):
    for line in sh("losetup -a").splitlines():
        if img in line: return line.split(":")[0].split("/")[-1]
def wsect(dev): return int(open(f"/sys/block/{dev}/stat").read().split()[6])
def jinfo(dev):
    f = glob.glob(f"/proc/fs/jbd2/{dev}-8/info")
    if not f: return None
    l = open(f[0]).read().splitlines()[0].split()
    return int(l[0])
def bench(dirp, dev):
    out = {}
    pre = f"{dirp}/pre.dat"
    sh(f"dd if=/dev/zero of={pre} bs=1M count=64 status=none && sync -f {pre}")
    for rep in range(REPS):
        for mode, sy in OPS:
            f = pre if mode == "overwrite" else f"{dirp}/app.dat"
            n = N if sy != "none" else 20000
            sh(f"sync -f {dirp}")
            w0 = wsect(dev) if dev else 0; j0 = jinfo(dev) if dev else None
            r = sh(f"{H}/fsyncbench {f} {mode} {sy} {n}").split()
            w1 = wsect(dev) if dev else 0; j1 = jinfo(dev) if dev else None
            sh(f"sync -f {dirp}")
            w2 = wsect(dev) if dev else 0
            rec = dict(ops_s=float(r[2]), med_us=float(r[3]), p99_us=float(r[4]))
            if dev:
                rec["kib_per_op_run"] = (w1 - w0) * 512 / 1024 / n
                rec["kib_per_op_total"] = (w2 - w0) * 512 / 1024 / n
            if j0 is not None: rec["commits_per_op"] = (j1 - j0) / n
            out.setdefault(f"{mode}+{sy}", []).append(rec)
            if mode == "append": os.unlink(f)
    os.unlink(pre)
    return out
res = {}
os.makedirs(MNT, exist_ok=True)
for name, img, opts in [("loop-nojournal", "img-nj.ext4", ""), ("loop-writeback", "img-j.ext4", "data=writeback"),
                        ("loop-ordered", "img-j.ext4", "data=ordered"), ("loop-journal", "img-j.ext4", "data=journal")]:
    sh(f"mount -o loop{','+opts if opts else ''} {S}/{img} {MNT}")
    dev = dev_of(f"{S}/{img}")
    res[name] = bench(MNT, dev)
    res[name]["_options"] = open(f"/proc/fs/ext4/{dev}/options").read().split()
    sh(f"umount {MNT}")
    print(name, "done", file=sys.stderr, flush=True)
os.makedirs(f"{S}/rootdir", exist_ok=True)
res["root-vda"] = bench(f"{S}/rootdir", None)
json.dump(res, open(sys.argv[1], "w"), indent=1)
