#!/usr/bin/env python3
"""Build the small directory tree used by the path-walk figure, record it, and
record what the kernel resolves for a set of paths.

Run as root (it mounts a loop ext4 image and chroots):
    python3 -I build_tree.py <workdir> <outdir>

<workdir>/tree becomes the root of the walk. A 16 MiB ext4 image is attached
to a free loop device and mounted on <workdir>/tree/mnt. Each path is resolved
by the kernel in a child process that has chrooted into the tree, once as root
and once as uid/gid 65534 (nobody), with open(path, O_PATH): the result is the
kernel's own name for the opened file (readlink of /proc/self/fd/N, which is
relative to the chroot) and its inode number, or the errno name.

Outputs: snapshot.json (every entry with lstat fields) and kernel.json (the
named presets plus random paths, each with both users' results).
"""
import errno, json, os, random, stat, subprocess, sys

work, out = sys.argv[1], sys.argv[2]
T = os.path.join(work, "tree")
IMG = os.path.join(work, "fsB.img")


def sh(*a):
    return subprocess.run(a, check=True, capture_output=True, text=True).stdout.strip()


def build():
    if os.path.ismount(os.path.join(T, "mnt")):
        sh("umount", os.path.join(T, "mnt"))
    for line in sh("losetup", "-j", IMG).splitlines():
        sh("losetup", "-d", line.split(":")[0])
    sh("rm", "-rf", T)
    os.makedirs(T)
    os.chmod(T, 0o755)
    mk = lambda p, m=0o755: (os.mkdir(os.path.join(T, p)), os.chmod(os.path.join(T, p), m))
    def wr(p, text, m=0o644):
        with open(os.path.join(T, p), "w") as f:
            f.write(text)
        os.chmod(os.path.join(T, p), m)
    ln = lambda target, p: os.symlink(target, os.path.join(T, p))
    mk("a"); mk("a/b"); mk("a/c")
    wr("a/b/f.txt", "hello\n")
    os.link(os.path.join(T, "a/b/f.txt"), os.path.join(T, "a/c/g.txt"))
    ln("/a/c", "a/abs")
    ln("missing", "a/gone")
    ln("a/b", "x")
    ln("loop2", "loop1")
    ln("loop1", "loop2")
    mk("priv", 0o700); wr("priv/key.txt", "k\n")
    mk("nosearch", 0o744); wr("nosearch/n.txt", "n\n")
    mk("noread", 0o711); wr("noread/r.txt", "r\n")
    mk("mnt")
    covered = os.lstat(os.path.join(T, "mnt")).st_ino
    if os.path.exists(IMG):
        os.unlink(IMG)
    sh("truncate", "-s", "16M", IMG)
    sh("mkfs.ext4", "-q", "-F", IMG)
    loop = sh("losetup", "-f", "--show", IMG)
    sh("mount", loop, os.path.join(T, "mnt"))
    wr("mnt/data.txt", "on fs B\n")
    ln("../a", "mnt/back")
    os.sync()
    return covered, loop


def snapshot(covered, loop):
    devs = {}
    entries = []
    for dirpath, dirnames, filenames in os.walk(T):
        dirnames.sort(); filenames.sort()
        for name in [None] + dirnames + filenames:
            p = dirpath if name is None else os.path.join(dirpath, name)
            if name is None and dirpath != T:
                continue
            st = os.lstat(p)
            if st.st_dev not in devs:
                devs[st.st_dev] = "AB"[len(devs)]
            dev = devs[st.st_dev]
            rel = "/" + os.path.relpath(p, T) if p != T else "/"
            rel = rel.replace("/.", "/") if rel == "/." else rel
            e = {"path": rel, "ino": st.st_ino, "dev": dev, "mode": oct(stat.S_IMODE(st.st_mode)),
                 "type": "d" if stat.S_ISDIR(st.st_mode) else "l" if stat.S_ISLNK(st.st_mode) else "f",
                 "nlink": st.st_nlink, "uid": st.st_uid}
            if stat.S_ISLNK(st.st_mode):
                e["target"] = os.readlink(p)
            entries.append(e)
    mnt = next(e for e in entries if e["path"] == "/mnt")
    mnt["covered_ino"] = covered  # the directory on fs A that the mount hides
    return {"entries": entries, "mounts": [{"at": "/mnt", "dev": mnt["dev"]}], "loop": loop}


def resolve_all(paths, uid):
    r, w = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(r)
        procfd = os.open("/proc/self/fd", os.O_PATH | os.O_DIRECTORY)
        os.chroot(T); os.chdir("/")
        if uid:
            os.setgroups([]); os.setgid(uid); os.setuid(uid)
        res = []
        for p in paths:
            try:
                fd = os.open(p, os.O_PATH)
                st = os.fstat(fd)
                res.append([os.readlink(str(fd), dir_fd=procfd), st.st_ino])
                os.close(fd)
            except OSError as ex:
                res.append(errno.errorcode[ex.errno])
        os.write(w, json.dumps(res).encode()); os.close(w)
        os._exit(0)
    os.close(w)
    data = b""
    while chunk := os.read(r, 1 << 16):
        data += chunk
    os.waitpid(pid, 0)
    return json.loads(data)


PRESETS = ["/a/b/../c/g.txt", "/x/../c/g.txt", "/a/abs/g.txt", "/mnt/back/b/f.txt", "/loop1",
           "/a/gone", "/a/b/f.txt/", "/priv/key.txt", "/nosearch/n.txt", "/noread/r.txt"]


def fuzz(snap, n, seed):
    """Random paths, mostly built by walking the recorded tree so that a fair
    share of them resolve; the rest mix in dots, missing names and slashes."""
    rng = random.Random(seed)
    kids = {}
    for e in snap["entries"]:
        if e["path"] != "/":
            parent, name = e["path"].rsplit("/", 1)
            kids.setdefault(parent or "/", []).append(name)
    names = sorted({x for v in kids.values() for x in v}) + ["nope", "lost+found"]
    out = set()
    while len(out) < n:
        here, comps = "/", []
        absolute = rng.random() < 0.75
        if not absolute:
            here = "/"  # the child's cwd is the root of the tree
        for _ in range(rng.randint(1, 6)):
            r = rng.random()
            if r < 0.6 and kids.get(here):
                c = rng.choice(kids[here])
            elif r < 0.75:
                c = ".."
            elif r < 0.82:
                c = "."
            else:
                c = rng.choice(names)
            comps.append(c)
            if c == "..":
                here = here.rsplit("/", 1)[0] or "/"
            elif c != ".":
                here = (here.rstrip("/") + "/" + c)
        p = ("/" if absolute else "") + "/".join(comps)
        if rng.random() < 0.1:
            p += "/"
        if rng.random() < 0.05:
            p = p.replace("/", "//", 1)
        out.add(p)
    return sorted(out)


def main():
    covered, loop = build()
    snap = snapshot(covered, loop)
    paths = PRESETS + [p for p in fuzz(snap, 1400, 13) if p not in PRESETS]
    root = resolve_all(paths, 0)
    nobody = resolve_all(paths, 65534)
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "snapshot.json"), "w") as f:
        json.dump(snap, f, indent=1)
    with open(os.path.join(out, "kernel.json"), "w") as f:
        json.dump({"kernel": os.uname().release, "presets": len(PRESETS),
                   "cases": [[p, a, b] for p, a, b in zip(paths, root, nobody)]}, f, separators=(",", ":"))
    for p, a, b in list(zip(paths, root, nobody))[:len(PRESETS)]:
        print(f"{p:22} root={a}  nobody={b}")
    from collections import Counter
    print("root outcomes:", Counter(x if isinstance(x, str) else "ok" for x in root))
    print("nobody outcomes:", Counter(x if isinstance(x, str) else "ok" for x in nobody))


if __name__ == "__main__":
    main()
