#!/usr/bin/env python3
"""Path-lookup latency with the dentry cache warm, cold in memory, and cold on disk.

Run as root:
    python3 -I lookup_bench.py setup <workdir>
    flock /tmp/locks/bench.lock taskset -c 2,3 python3 -I lookup_bench.py run <workdir> <statbench> <out.json>
    python3 -I lookup_bench.py teardown <workdir>

setup makes two 256 MiB ext4 images (one with dir_index, one without),
attaches each to a free loop device, and fills them:
a chain of 32 nested directories named d, and a directory "big" of 100,000
empty files f000000..f099999.

run times fstatat() through statbench in three states:
  warm    every dentry cached (many calls, ns per call);
  memory  after umount, BLKFLSBUF on the loop device (drops that device's
          block cache only) and mount, so the dentries, inodes and blocks
          are gone; the loop device runs without direct I/O and its image
          file is in the page cache, so each block read is served from memory;
  disk    the same, with the loop device switched to direct I/O, so each
          block read goes to the VM's virtio disk.
Each cold sample is one call after a fresh mount. Reads issued to the loop
device during the call are counted from /sys/block/loopN/stat. (Remounting
alone, with the loop device held open, did not keep its block cache: an
earlier run counted the same reads in both states.)

The machine-wide /proc/sys/vm/drop_caches was not used: the VM is shared with
other jobs, and remounting a private file system evicts only its own caches.
"""
import json, os, subprocess, sys, time, fcntl

BLKFLSBUF = 0x1261
DEPTHS = [1, 2, 4, 8, 16, 32]
REPS = 15


def sh(*a):
    return subprocess.run(a, check=True, capture_output=True, text=True).stdout.strip()


def images(work):
    return {"T": (os.path.join(work, "fsT.img"), os.path.join(work, "mT"), []),
            "L": (os.path.join(work, "fsL.img"), os.path.join(work, "mL"), ["-O", "^dir_index"])}


def loop_of(img):
    return sh("losetup", "-j", img).split(":")[0]


def setup(work):
    for key, (img, mnt, opts) in images(work).items():
        sh("truncate", "-s", "256M", img)
        sh("mkfs.ext4", "-q", "-F", "-N", "120000", "-E", "lazy_itable_init=0,lazy_journal_init=0", *opts, img)
        loop = sh("losetup", "-f", "--show", img)
        os.makedirs(mnt, exist_ok=True)
        sh("mount", loop, mnt)
        if key == "T":
            p = mnt
            for _ in range(32):
                p = os.path.join(p, "d")
                os.mkdir(p)
        big = os.path.join(mnt, "big")
        os.mkdir(big)
        for i in range(100000):
            os.close(os.open(os.path.join(big, f"f{i:06d}"), os.O_CREAT | os.O_WRONLY, 0o644))
        os.sync()
        print(key, loop, mnt, sh("dumpe2fs", "-h", loop).count("dir_index") and "dir_index" or "no dir_index")


def reads(loop):
    with open(f"/sys/block/{os.path.basename(loop)}/stat") as f:
        return int(f.read().split()[0])


def remount(loop, mnt, flush):
    sh("umount", mnt)
    if flush:
        fd = os.open(loop, os.O_RDONLY)
        fcntl.ioctl(fd, BLKFLSBUF, 0)
        os.close(fd)
    sh("mount", loop, mnt)


def once(sb, loop, mnt, path):
    r0 = reads(loop)
    ns, err = map(int, sh(sb, "once", mnt, path).split())
    return {"ns": ns, "err": err, "reads": reads(loop) - r0}


def chain(k):
    return "/".join(["d"] * k)


def run(work, sb, out):
    imgs = images(work)
    loopT, loopL = loop_of(imgs["T"][0]), loop_of(imgs["L"][0])
    mT, mL = imgs["T"][1], imgs["L"][1]
    res = {"kernel": os.uname().release, "depths": DEPTHS, "reps": REPS}
    # Warm: 7 reps of 200,000 calls each.
    paths = [chain(k) for k in DEPTHS] + ["nope", "big/f099999", "big/nope"]
    for p in ["big/f099999", "big/nope"]:
        subprocess.run([sb, "once", mT, p], capture_output=True)
    warm = sh(sb, "warm", mT, "200000", "7", *paths).splitlines()
    res["warm"] = {line.split()[0]: [float(x) for x in line.split()[1:]] for line in warm}
    warmL = sh(sb, "warm", mL, "200000", "7", "big/f099999", "big/nope").splitlines()
    res["warm_nodirindex"] = {line.split()[0]: [float(x) for x in line.split()[1:]] for line in warmL}
    # Cold.
    for tier, dio in [("memory", "off"), ("disk", "on")]:
        res[tier] = {}
        for loop, img in [(loopT, imgs["T"][0]), (loopL, imgs["L"][0])]:
            sh("losetup", f"--direct-io={dio}", loop)
            if dio == "off":
                with open(img, "rb") as f:  # bring the image file into the page cache
                    while f.read(1 << 20):
                        pass
        for k in DEPTHS:
            res[tier][chain(k)] = []
            for _ in range(REPS):
                remount(loopT, mT, True)
                res[tier][chain(k)].append(once(sb, loopT, mT, chain(k)))
        for key, loop, mnt in [("T", loopT, mT), ("L", loopL, mL)]:
            for name in ["big/f000000", "big/f099999", "big/nope"]:
                lst = res[tier][f"{key}:{name}"] = []
                for _ in range(REPS):
                    remount(loop, mnt, True)
                    lst.append(once(sb, loop, mnt, name))
        print(tier, "done", flush=True)
    res["lscpu_model"] = [l for l in sh("lscpu").splitlines() if l.startswith("Model name")][0]
    with open(out, "w") as f:
        json.dump(res, f, indent=0)


def teardown(work):
    for img, mnt, _ in images(work).values():
        if os.path.ismount(mnt):
            sh("umount", mnt)
        for line in sh("losetup", "-j", img).splitlines():
            sh("losetup", "-d", line.split(":")[0])
        os.unlink(img)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "setup":
        setup(sys.argv[2])
    elif cmd == "run":
        run(sys.argv[2], sys.argv[3], sys.argv[4])
    else:
        teardown(sys.argv[2])
