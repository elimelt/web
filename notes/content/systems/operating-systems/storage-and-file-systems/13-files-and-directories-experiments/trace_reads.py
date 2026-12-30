#!/usr/bin/env python3
"""Records which blocks Linux reads from a volume, in order.

    sudo unshare -m python3 -I trace_reads.py IMAGE [-o MOUNT_OPTIONS] -- COMMAND...

Mounts IMAGE read-only on a loop device after dropping that device's cached
blocks, then runs COMMAND in the mounted root, and prints as JSON the reads
issued to the device by the mount and by the command (block_rq_issue
tracepoint, in an instance of its own). Run it in a mount namespace of its
own, as above, so that nothing stays mounted.
"""
import fcntl, json, os, subprocess, sys, tempfile

i = sys.argv.index("--")
image, opts, cmd = sys.argv[1], (sys.argv[3] if i > 2 else ""), sys.argv[i + 1:]
sh = lambda *a, **k: subprocess.run(a, check=True, capture_output=True, text=True, **k).stdout.strip()
work = tempfile.mkdtemp()
tracefs, mnt = work + "/t", work + "/m"
os.mkdir(tracefs), os.mkdir(mnt)
sh("mount", "-t", "tracefs", "tracefs", tracefs)
loop = sh("losetup", "-r", "-f", "--show", image)
inst = f"{tracefs}/instances/reads{os.getpid()}"
os.mkdir(inst)

def put(name, text):
    with open(f"{inst}/{name}", "w") as f:
        f.write(text)

def take():
    rows = []
    for line in open(f"{inst}/trace"):
        if "block_rq_issue:" in line:
            f = line.split("block_rq_issue:")[1].split()
            # dev flags bytes (cmd) sector + sectors ...
            at = f.index("+")
            rows.append({"flags": f[1], "block": int(f[at - 1]) / 8, "blocks": int(f[at + 1]) / 8, "by": line.split("-")[0].strip()})
    put("trace", "")
    return rows

try:
    dev = os.stat(loop).st_rdev
    put("events/block/block_rq_issue/filter", f"dev == {os.major(dev) << 20 | os.minor(dev)}")
    fd = os.open(loop, os.O_RDONLY)
    fcntl.ioctl(fd, 0x1261, 0)  # BLKFLSBUF
    os.close(fd)
    put("events/block/block_rq_issue/enable", "1")
    sh("mount", "-t", "ext4", "-o", "ro,noload" + opts, loop, mnt)
    mount = take()
    r = subprocess.run(cmd, cwd=mnt, capture_output=True, text=True)
    out = {"kernel": os.uname().release, "command": cmd, "output": r.stdout[:200], "status": r.returncode, "mount": mount, "command_reads": take()}
    print(json.dumps(out))
finally:
    put("events/block/block_rq_issue/enable", "0")
    os.rmdir(inst)
    if os.path.ismount(mnt):
        sh("umount", mnt)
    sh("losetup", "-d", loop)
    sh("umount", tracefs)
