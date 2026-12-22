"""Records reference behaviour for the link-graph figure on real tmpfs.

Mounts a tmpfs at a scratch directory and a second tmpfs on its mnt/
subdirectory, then, for each random command sequence, runs the commands in
a forked child chrooted into the scratch directory, so that absolute
symlink targets resolve as they do in the figure. Each command is carried
out with the system calls the figure's model names (link without following
a final symlink, symlink, unlink, rename, mkdir, open/write/close, open/
read/close, open, pread, close). After every command it records the result
(ok, fd N, data:TEXT, or an errno name) and a snapshot: for every name
reachable from / without following symlinks, the device, inode number,
type, link count and contents (or symlink target); and for every open
descriptor, the device, inode number and link count.

Run as root:  python3 -I record.py  (writes fixture.json beside it).
"""
import errno
import json
import os
import random
import stat
import subprocess
import sys
import tempfile

NAMES = ["notes.txt", "shared.txt", "link.txt", "a", "b", "d", "d/x", "d/e", "d/e/f", "mnt/report.txt", "mnt/y", "mnt/z", "mnt", "../notes.txt", "d/../a", "loop", "."]
SETUP = ["mkdir d", "mkdir d/e", "echo x > a", "ln notes.txt shared.txt", "ln -s notes.txt link.txt", "ln -s loop loop", "mkdir mnt/y", "open notes.txt"]
TARGETS = ["notes.txt", "/notes.txt", "shared.txt", "a", "d", "d/x", "/mnt/report.txt", "mnt/y", "loop", "missing", "../mnt/report.txt", "/d"]


def gen(rng):
    cmds = ["echo hello > /notes.txt", "echo draft > /mnt/report.txt"]
    cmds += [c for c in SETUP if rng.random() < 0.6]
    for _ in range(rng.randint(8, 30)):
        r = rng.random()
        p, q = rng.choice(NAMES), rng.choice(NAMES)
        if r < 0.18:
            cmds.append(f"ln {p} {q}")
        elif r < 0.32:
            cmds.append(f"ln -s {rng.choice(TARGETS)} {q}")
        elif r < 0.46:
            cmds.append(f"rm {p}")
        elif r < 0.58:
            cmds.append(f"mv {p} {q}")
        elif r < 0.64:
            cmds.append(f"mkdir {p}")
        elif r < 0.72:
            cmds.append(f"echo {rng.choice(['one', 'two', 'three'])} > {p}")
        elif r < 0.80:
            cmds.append(f"cat {p}")
        elif r < 0.88:
            cmds.append(f"open {p}")
        elif r < 0.94:
            cmds.append(f"read {rng.randint(3, 5)}")
        else:
            cmds.append(f"close {rng.randint(3, 5)}")
    return cmds


def run(cmd):
    w = cmd.split()
    try:
        if w[0] == "ln" and w[1] == "-s":
            os.symlink(w[2], w[3])
        elif w[0] == "ln":
            os.link(w[1], w[2], follow_symlinks=False)
        elif w[0] == "rm":
            os.unlink(w[1])
        elif w[0] == "mv":
            os.rename(w[1], w[2])
        elif w[0] == "mkdir":
            os.mkdir(w[1])
        elif w[0] == "echo":
            fd = os.open(w[-1], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)
            try:
                os.write(fd, (" ".join(w[1:-2]) + "\n").encode())
            finally:
                os.close(fd)
        elif w[0] == "cat":
            fd = os.open(w[1], os.O_RDONLY)
            try:
                return "data:" + os.read(fd, 4096).decode()
            finally:
                os.close(fd)
        elif w[0] == "open":
            return f"fd {os.open(w[1], os.O_RDONLY)}"
        elif w[0] == "read":
            return "data:" + os.pread(int(w[1]), 4096, 0).decode()
        elif w[0] == "close":
            os.close(int(w[1]))
        return "ok"
    except OSError as e:
        return errno.errorcode[e.errno]


def snapshot(devs):
    names = []
    root = os.lstat("/")
    devs.setdefault(root.st_dev, len(devs))

    def walk(d, prefix):
        for name in sorted(os.listdir(d or "/")):
            path = f"{prefix}/{name}"
            st = os.lstat(path)
            dev = devs.setdefault(st.st_dev, len(devs))
            if stat.S_ISDIR(st.st_mode):
                kind, extra = "dir", ""
            elif stat.S_ISLNK(st.st_mode):
                kind, extra = "symlink", os.readlink(path)
            else:
                kind = "file"
                with open(path, "rb") as f:
                    extra = f.read().decode()
            names.append([path, dev, st.st_ino, kind, st.st_nlink, extra])
            if kind == "dir":
                walk(path, path)

    walk("", "")
    fds = []
    for fd in range(3, 12):
        try:
            st = os.fstat(fd)
        except OSError:
            continue
        fds.append([fd, devs.setdefault(st.st_dev, len(devs)), st.st_ino, st.st_nlink])
    return {"root": [devs.setdefault(root.st_dev, len(devs)), root.st_ino, root.st_nlink], "names": names, "fds": fds}


def child(base, cmds, w):
    os.dup2(w, 1)
    os.closerange(3, 4096)
    os.chroot(base)
    os.chdir("/")
    devs = {}
    out = []
    for c in cmds:
        res = run(c)
        out.append({"cmd": c, "res": res, "snap": snapshot(devs)})
    os.write(1, json.dumps(out).encode())
    os._exit(0)


def one(cmds):
    base = tempfile.mkdtemp(prefix="lg-")
    subprocess.run(["mount", "-t", "tmpfs", "none", base], check=True)
    os.mkdir(os.path.join(base, "mnt"))
    subprocess.run(["mount", "-t", "tmpfs", "none", os.path.join(base, "mnt")], check=True)
    r, w = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(r)
        child(base, cmds, w)
    os.close(w)
    chunks = []
    while True:
        b = os.read(r, 65536)
        if not b:
            break
        chunks.append(b)
    os.close(r)
    os.waitpid(pid, 0)
    subprocess.run(["umount", os.path.join(base, "mnt")], check=True)
    subprocess.run(["umount", base], check=True)
    os.rmdir(base)
    return json.loads(b"".join(chunks))


def main():
    rng = random.Random(11)
    seqs = []
    for _ in range(int(sys.argv[1]) if len(sys.argv) > 1 else 45):
        seqs.append(one(gen(rng)))
    # The note's own example.
    seqs.append(one(["echo hello > /notes.txt", "echo draft > /mnt/report.txt", "ln notes.txt shared.txt", "ln -s notes.txt link.txt",
                     "open shared.txt", "rm notes.txt", "cat shared.txt", "cat link.txt", "rm shared.txt", "read 3", "close 3",
                     "ln /mnt/report.txt r", "ln -s /mnt/report.txt r", "cat r", "mv r /mnt/r", "ln d d2", "mkdir d", "ln d d2",
                     "ln -s loop loop", "cat loop"]))
    seqs.append(one(["echo hello > /notes.txt", "echo draft > /mnt/report.txt", "mkdir d", "mkdir d/e", "mv d d/e/x", "mv d/e d",
                     "mv d mnt", "mv mnt d", "mkdir f", "mv d f", "mv f d", "ln -s d/e s", "mv s/.. t", "mv notes.txt d",
                     "mv d/e notes.txt", "echo new > link.txt", "ln -s gone link.txt", "echo new > link.txt", "cat gone",
                     "open d", "read 3", "mv d/e g", "close 3", "rm g", "rm mnt", "mv . x", "ln . x"]))
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "fixture.json"), "w") as f:
        json.dump([compact(s) for s in seqs], f, separators=(",", ":"))


def compact(seq):
    """Renames each (device, inode) to a small number in order of first
    appearance (a bijection, so identity is kept) and writes each step as
    [command, result, root, names, fds] with names as 'path dev:n kind nlink'
    strings and contents in a separate map by inode."""
    ids = {}
    out = []
    for step in seq:
        snap = step["snap"]
        def ref(dev, ino):
            return f"{dev}:{ids.setdefault((dev, ino), len(ids))}"
        root = f"{ref(snap['root'][0], snap['root'][1])} {snap['root'][2]}"
        names = []
        extras = {}
        for path, dev, ino, kind, nlink, extra in snap["names"]:
            r = ref(dev, ino)
            names.append(f"{path} {r} {kind[0]} {nlink}")
            if extra:
                extras[r] = extra
        fds = [f"{fd} {ref(dev, ino)} {nlink}" for fd, dev, ino, nlink in snap["fds"]]
        out.append([step["cmd"], step["res"], root, names, fds, extras])
    return out


if __name__ == "__main__":
    main()
