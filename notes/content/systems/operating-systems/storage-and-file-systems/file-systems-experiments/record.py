#!/usr/bin/env python3
"""record.py OUT NAME HOW SYNC OPTS WAIT [BYTES OLD FEATURES]: boots a small guest that saves one file and
records every write and flush its ext4 sends to the disk, with the second each one reached the log.
runs.txt has the arguments of every run after OUT: xargs -L 1 python3 record.py OUT < runs.txt
Needs QEMU, e2fsprogs, a bzImage in $KERNEL, and gcc for the static guest program."""
import os, re, struct, subprocess, sys, time, json
H = os.path.dirname(os.path.abspath(__file__))
out, name, how, sync, opts, wait, *rest = sys.argv[1:]
new, old, feat = (rest + ["6000", "6000", ""][len(rest):])
d = f"{out}/{name}"; os.makedirs(f"{d}/seed/d", exist_ok=True)
sh = lambda *a, **k: subprocess.run(a, check=True, **k)
disk, log = f"{d}/disk", f"{d}/log"
open(f"{d}/seed/d/config", "wb").write(b"O" * int(old))
if "x" in sync: open(f"{d}/seed/d/other", "wb").write(b"-")
for f in disk, log:
    if os.path.exists(f): os.unlink(f)
    open(f, "wb").truncate(64 << 20)
sh("mkfs.ext4", "-q", "-F", "-b", "4096", "-E", "lazy_itable_init=0,lazy_journal_init=0", "-O", feat or "^metadata_csum_seed", "-d", f"{d}/seed", disk, "62M")
# Every free block holds S, to stand for what deleted files left there.
free = re.findall(r"^  Free blocks: (.*)$", subprocess.run(["dumpe2fs", disk], capture_output=True, text=True).stdout, re.M)
with open(disk, "r+b") as f:
    for a in ",".join(free).replace(" ", "").split(","):
        if a:
            lo, _, hi = a.partition("-"); hi = int(hi or lo); lo = int(lo)
            f.seek(lo * 4096); f.write(b"S" * 4096 * (hi - lo + 1))
sh("cp", disk, f"{d}/base")
sh("gcc", "-O1", "-static", "-Wall", "-Wno-unused-result", "-o", f"{d}/init", f"{H}/guest.c")
def cpio(name, mode, body):
    h = b"070701" + b"".join(b"%08x" % v for v in (1, mode, 0, 0, 1, 0, len(body), 0, 0, 0, 0, len(name) + 1, 0)) + name.encode() + b"\0"
    return h + b"\0" * (-len(h) % 4) + body + b"\0" * (-len(body) % 4)
open(f"{d}/initrd", "wb").write(cpio("init", 0o100755, open(f"{d}/init", "rb").read()) + cpio("TRAILER!!!", 0, b""))
q = subprocess.Popen(["qemu-system-x86_64", "-M", "q35", "-m", "256", "-nographic", "-no-reboot", "-net", "none", "-kernel", os.environ["KERNEL"], "-initrd", f"{d}/initrd",
    "-append", f"console=ttyS0 quiet panic=-1 bdev_allow_write_mounted=1 how={how} sync={sync} opts={opts} wait={wait} bytes={new}",
    "-blockdev", f"driver=file,filename={disk},node-name=f", "-blockdev", f"driver=file,filename={log},node-name=l",
    "-blockdev", "driver=blklogwrites,file=f,log=l,node-name=d", "-device", "virtio-blk-pci,drive=d,write-cache=on"],
    stdin=subprocess.DEVNULL, stdout=open(f"{d}/console", "wb"), stderr=subprocess.STDOUT)
# Follow the log as it grows: each entry is a 512-byte header (sector, count, flags, length) and its data.
fd, at, times = os.open(log, os.O_RDONLY), 512, []
while True:
    done = q.poll() is not None
    while True:
        h = os.pread(fd, 32, at)
        if not any(h): break
        times.append(time.monotonic()); s, n, fl, dl = struct.unpack("<QQQQ", h)
        at += 512 + (0 if fl & 4 else n * 512)
    if done: break
    time.sleep(0.002)
json.dump(times, open(f"{d}/times.json", "w"))
txt = open(f"{d}/console", errors="replace").read()
print(name, len(times), "log entries", re.findall(r"FAIL.*|DONE|EXT4.*", txt))
