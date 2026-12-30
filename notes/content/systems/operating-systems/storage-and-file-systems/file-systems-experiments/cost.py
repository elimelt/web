#!/usr/bin/env python3
"""cost.py OUT.json: five rounds of cost.c and of single writes with one sync call each, on a fresh ext4 with its
defaults, on a loop device with direct I/O. Counts come from /sys/block/DEV/stat. Run as root with the machine to itself."""
import json, mmap, os, statistics as st, subprocess, sys, tempfile, time
H = os.path.dirname(os.path.abspath(__file__)); T = tempfile.mkdtemp(prefix="cost-", dir=os.environ.get("ON", "/tmp"))
sh = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True).stdout.strip()
img, mnt = f"{T}/img", f"{T}/mnt"; os.mkdir(mnt); open(img, "wb").truncate(256 << 20)
sh("gcc", "-O2", "-D_GNU_SOURCE", "-o", f"{T}/cost", f"{H}/cost.c")
sh("mkfs.ext4", "-q", "-F", img); loop = sh("losetup", "--direct-io=on", "-f", "--show", img); dev = os.path.basename(loop)
buf = mmap.mmap(-1, 4096); buf.write(b"x" * 4096)
def disk():
    f = open(f"/sys/block/{dev}/stat").read().split(); return int(f[4]), int(f[6]) / 2, int(f[15])
def loop_of(append, sync, n=1000):
    p = f"{mnt}/one.dat"
    if append and os.path.exists(p): os.unlink(p)
    if not append: open(p, "wb").write(b"y" * (4 << 20))
    fd = os.open(p, os.O_RDWR | os.O_CREAT); os.sync(); time.sleep(.2); a, us = disk(), []
    for i in range(n):
        os.pwrite(fd, buf, 4096 * (i if append else i % 1024)); t = time.perf_counter(); sync(fd); us.append((time.perf_counter() - t) * 1e6)
    b = disk(); os.close(fd)
    return dict(writes=(b[0] - a[0]) / n, kib=(b[1] - a[1]) / n, flushes=(b[2] - a[2]) / n, us=st.median(us))
rounds = {}
try:
    sh("mount", loop, mnt)
    for _ in range(5):
        for l in sh(f"{T}/cost", mnt, dev, "400").splitlines():
            r = json.loads(l); rounds.setdefault(f"save, fsync file {r.pop('fsync_file')}, fsync directory {r.pop('fsync_dir')}", []).append(r)
        for a, f in ((0, os.fdatasync), (0, os.fsync), (1, os.fdatasync), (1, os.fsync)):
            rounds.setdefault(f"{'append' if a else 'overwrite'} 4 KiB, {f.__name__}", []).append(loop_of(a, f))
finally:
    subprocess.run(["umount", mnt]); sh("losetup", "-d", loop); os.unlink(img); os.unlink(f"{T}/cost"); os.rmdir(mnt); os.rmdir(T)
res = {k: {m: dict(median=round(st.median(r[m] for r in v), 2), min=round(min(r[m] for r in v), 2), max=round(max(r[m] for r in v), 2)) for m in v[0]} for k, v in rounds.items()}
json.dump(dict(kernel=os.uname().release, rounds=5, rows=res), open(sys.argv[1], "w"), indent=1)
for k, v in res.items(): print(f"{k:42s}", {m: tuple(x.values()) for m, x in v.items()})
