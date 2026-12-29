#!/usr/bin/env python3
"""Records what the kernel does with a uid_map, for the uid_map figure.

For each case (a list of map lines and a writer), a child process drops to
uid/gid 1000 with no supplementary groups, calls unshare(CLONE_NEWUSER), and
the map is written either by the child itself (an unprivileged creator, which
first writes "deny" to setgroups) or by the parent, which is root in the
initial namespace and so holds CAP_SETUID and CAP_SETFCAP there. gid_map gets
the same lines. The child then becomes uid 0 inside if 0 is mapped (otherwise
it stays the creating process, which keeps its capabilities in the namespace
until it calls execve), and for each test file records stat's st_uid as seen
inside, whether open(O_WRONLY) succeeds, and whether chown(path, 0, -1)
succeeds; it also creates a new file. The parent records each file's owner
as seen from the host afterwards. Run as root:

    python3 uidmap_record.py > uidmap.json

Kernel recorded: see "kernel" in the output.
"""

import ctypes
import errno
import json
import os
import random
import shutil
import sys

CREATOR = 1000
DIR = "/tmp/uidmap-record"
# name, host owner (kuid, and the same kgid), mode. Must match FILES in
# notes/src/figures/systems/security/namespaces-and-containers/id-map/model.ts.
FILES = [
    ("/home/u/notes", 1000, 0o600),
    ("/root/key", 0, 0o600),
    ("rootfs/etc/passwd", 100000, 0o644),
    ("rootfs/srv/db", 101000, 0o600),
    ("/home/v/private", 2000, 0o600),
    ("/tmp/shared", 2000, 0o666),
]

libc = ctypes.CDLL(None, use_errno=True)
PR_SET_DUMPABLE = 4


def err_name(e):
    return errno.errorcode.get(e, str(e))


def write_file(path, text):
    try:
        fd = os.open(path, os.O_WRONLY)
        try:
            os.write(fd, text.encode())
        finally:
            os.close(fd)
        return "ok"
    except OSError as e:
        return err_name(e.errno)


def map_text(lines):
    return "".join(f"{a} {b} {c}\n" for a, b, c in lines)


def setup_files():
    shutil.rmtree(DIR, ignore_errors=True)
    os.mkdir(DIR)
    os.chmod(DIR, 0o777)
    for i, (_, owner, mode) in enumerate(FILES):
        p = f"{DIR}/f{i}"
        with open(p, "w") as f:
            f.write("x\n")
        os.chown(p, owner, owner)
        os.chmod(p, mode)


def child(lines, writer, to_parent, from_parent):
    os.setgroups([])
    os.setresgid(CREATOR, CREATOR, CREATOR)
    os.setresuid(CREATOR, CREATOR, CREATOR)
    libc.prctl(PR_SET_DUMPABLE, 1, 0, 0, 0)
    os.unshare(os.CLONE_NEWUSER)
    if writer == "self":
        write_file("/proc/self/setgroups", "deny")
        if lines is None:
            uid_res = gid_res = "unwritten"
        else:
            uid_res = write_file("/proc/self/uid_map", map_text(lines))
            gid_res = write_file("/proc/self/gid_map", map_text(lines))
    else:
        os.write(to_parent, b"go")
        reply = json.loads(os.read(from_parent, 4096))
        uid_res, gid_res = reply["uid"], reply["gid"]
    with open("/proc/self/uid_map") as f:
        installed = [[int(x) for x in line.split()] for line in f if line.strip()]
    became_root = False
    try:
        os.setresgid(0, 0, 0)
        os.setresuid(0, 0, 0)
        became_root = True
    except OSError:
        pass
    out = {"uid_map": uid_res, "gid_map": gid_res, "installed": installed,
           "became_root": became_root, "uid_inside": os.getuid(), "files": []}
    for i in range(len(FILES)):
        p = f"{DIR}/f{i}"
        st = os.stat(p)
        try:
            fd = os.open(p, os.O_WRONLY)
            os.close(fd)
            w = "ok"
        except OSError as e:
            w = err_name(e.errno)
        try:
            os.chown(p, 0, -1)
            c = "ok"
        except OSError as e:
            c = err_name(e.errno)
        out["files"].append({"inside": st.st_uid, "write": w, "chown": c})
    try:
        fd = os.open(f"{DIR}/new", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
        os.close(fd)
        out["new_inside"] = os.stat(f"{DIR}/new").st_uid
    except OSError as e:
        out["new_inside"] = err_name(e.errno)
    os.write(to_parent, json.dumps(out).encode())
    os._exit(0)


def run(lines, writer):
    setup_files()
    c2p_r, c2p_w = os.pipe()
    p2c_r, p2c_w = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(c2p_r)
        os.close(p2c_w)
        try:
            child(lines, writer, c2p_w, p2c_r)
        except BaseException as e:  # report, never hang the parent
            os.write(c2p_w, json.dumps({"error": repr(e)}).encode())
            os._exit(1)
    os.close(c2p_w)
    os.close(p2c_r)
    if writer == "root":
        assert os.read(c2p_r, 2) == b"go"
        if lines is None:
            reply = {"uid": "unwritten", "gid": "unwritten"}
        else:
            reply = {"uid": write_file(f"/proc/{pid}/uid_map", map_text(lines)),
                     "gid": write_file(f"/proc/{pid}/gid_map", map_text(lines))}
        os.write(p2c_w, json.dumps(reply).encode())
    data = b""
    while True:
        chunk = os.read(c2p_r, 65536)
        if not chunk:
            break
        data += chunk
    os.waitpid(pid, 0)
    out = json.loads(data)
    if "error" in out:
        raise RuntimeError(out["error"])
    for i, f in enumerate(out["files"]):
        f["outside_after"] = os.stat(f"{DIR}/f{i}").st_uid
    out["new_outside"] = os.stat(f"{DIR}/new").st_uid if os.path.exists(f"{DIR}/new") else None
    return out


FIXED = [
    (None, "self"),
    ([[0, 1000, 1]], "self"),
    ([[0, 1000, 1]], "root"),
    ([[1000, 1000, 1]], "self"),
    ([[5, 1000, 1]], "self"),
    ([[0, 1001, 1]], "self"),
    ([[0, 1000, 2]], "self"),
    ([[0, 1000, 1], [1, 100000, 65536]], "self"),
    ([[0, 1000, 1], [1, 100000, 65536]], "root"),
    ([[0, 100000, 65536]], "self"),
    ([[0, 100000, 65536]], "root"),
    ([[0, 2000, 1]], "self"),
    ([[0, 2000, 1]], "root"),
    ([[0, 0, 1]], "root"),
    ([[0, 0, 4294967295]], "root"),
    ([[0, 100000, 10], [5, 200000, 10]], "root"),
    ([[0, 100000, 10], [20, 100005, 10]], "root"),
    ([[0, 1000, 0]], "self"),
    ([[0, 1000, 0]], "root"),
    ([[4294967290, 1000, 10]], "root"),
    ([[0, 4294967290, 10]], "root"),
    ([[0, 4294967295, 1]], "root"),
    ([[4294967295, 1000, 1]], "root"),
    ([[4294967294, 1000, 1]], "root"),
    ([[4294967296, 1000, 1]], "self"),
    ([[1000, 100000, 1], [0, 1000, 1]], "root"),
    ([[0, 101000, 1], [1, 100000, 1000]], "root"),
]


def random_cases(n, seed):
    rng = random.Random(seed)
    anchors = [0, 1, 5, 1000, 2000, 65534, 100000, 101000]
    cases = []
    for _ in range(n):
        lines = []
        for _ in range(rng.randint(1, 4)):
            a = max(0, rng.choice(anchors) + rng.randint(-3, 3) * rng.choice([1, 1000]))
            b = max(0, rng.choice(anchors) + rng.randint(-3, 3) * rng.choice([1, 1000]))
            c = rng.choice([1, 1, 2, 10, 1000, 65536])
            lines.append([a, b, c])
        cases.append((lines, rng.choice(["self", "root", "root"])))
    return cases


def main():
    if os.geteuid() != 0:
        sys.exit("run as root")
    cases = FIXED + random_cases(80, 22)
    records = []
    for lines, writer in cases:
        r = run(lines, writer)
        records.append({"lines": lines, "writer": writer, **r})
    shutil.rmtree(DIR, ignore_errors=True)
    json.dump({
        "kernel": os.uname().release,
        "creator": CREATOR,
        "files": [{"name": n, "owner": o, "mode": m} for n, o, m in FILES],
        "cases": records,
    }, sys.stdout, separators=(",", ":"))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
