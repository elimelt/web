#!/usr/bin/env python3
"""Metadata (create/stat/unlink) and page-cache read benchmarks.
Run as: flock /tmp/claude-0/locks/bench.lock taskset -c 2,3 python3 run_meta_read.py OUT.json"""
import json, os, subprocess, sys
H = os.path.dirname(os.path.abspath(__file__)); S = os.path.dirname(H); MNT = f"{S}/mnt"
def sh(c): return subprocess.run(c, shell=True, check=True, capture_output=True, text=True).stdout
res = {"meta": {}, "read": {}, "jbd2": {}}
def meta(name, d):
    for size in (0, 4096):
        for rep in range(5):
            r = sh(f"{H}/meta {d}/m{rep} 10000 {size}").split()
            res["meta"].setdefault(f"{name}/{size}", []).append([float(x) for x in r])
            sh(f"sync -f {d}")
os.makedirs(f"{S}/rootdir", exist_ok=True)
meta("root-vda", f"{S}/rootdir")
os.makedirs("/dev/shm/fs-bench", exist_ok=True); meta("tmpfs", "/dev/shm/fs-bench"); os.rmdir("/dev/shm/fs-bench")
for name, img, opts in [("loop-nojournal", "img-nj.ext4", ""), ("loop-ordered", "img-j.ext4", ",data=ordered")]:
    sh(f"mount -o loop{opts} {S}/{img} {MNT}")
    meta(name, MNT)
    if name == "loop-ordered":
        dev = [l.split(":")[0].split("/")[-1] for l in sh("losetup -a").splitlines() if img in l][0]
        info = lambda: open(f"/proc/fs/jbd2/{dev}-8/info").read()
        res["jbd2"]["before"] = info()
        sh(f"{H}/fsyncbench {MNT}/a.dat append fsync 2000")
        res["jbd2"]["after_2000_append_fsync"] = info()
    sh(f"umount {MNT}")
# reads: 512 MiB file on the root fs (no journal), written once and synced
F = f"{S}/rootdir/read.dat"
sh(f"dd if=/dev/urandom of={F} bs=1M count=512 status=none && sync -f {F}")
N = 131072  # 512 MiB of 4 KiB reads
for rep in range(5):
    for pat in ("seq", "rand"):
        for cache in ("cold", "direct", "warm"):
            if cache == "warm": sh(f"cat {F} > /dev/null")
            n = N if not (pat == "rand" and cache != "warm") else 20000
            r = sh(f"{H}/readbench {F} {pat} {cache} {n}").split()
            res["read"].setdefault(f"{pat}/{cache}", []).append(dict(MiBs=float(r[2]), mean_us=float(r[3])))
os.unlink(F)
json.dump(res, open(sys.argv[1], "w"), indent=1)
