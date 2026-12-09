"""Convert an `strace -f -y` trace into the vnode operations Coda's Venus would log.

Usage: python3 strace2ops.py TRACE BEFORE.json AFTER.json OUT.jsonl

BEFORE.json and AFTER.json are snapshot.py outputs of the volume directory
taken just before and after the traced workload. Only operations on objects
inside the volume are emitted. The mapping follows Venus (coda-src/venus):

  open for write, last writer closes   -> store   (fsobj::Close -> Store)
  open(O_TRUNC) of an existing file,
  truncate, ftruncate                  -> store   (LogSetAttr -> LogTruncate -> LogStore)
  utimensat/utimes                     -> utimes
  chmod family / chown family          -> chmod / chown
  open(O_CREAT) of a new name          -> create
  unlink / rmdir / mkdir / symlink /
  link / rename                        -> remove / rmdir / mkdir / symlink / link / rename

A rename into the volume from outside becomes create + store (Coda returns
EXDEV across volumes and tools fall back to copying); a rename out of the
volume becomes removal of the subtree. After replaying the trace, the model's
namespace is compared with AFTER.json; a mismatch is reported.
"""
import json
import os
import re
import sys
from collections import Counter

LINE = re.compile(r"^(\d+)\s+(.*)$")
CALL = re.compile(r"^([a-z0-9_]+)\((.*)$", re.S)
RESUMED = re.compile(r"^<\.\.\. ([a-z0-9_]+) resumed>(.*)$", re.S)
RET = re.compile(r"\)\s+=\s+(-?\d+|\?)(?:<([^>]*)>)?(?:\s+(E[A-Z0-9]+))?.*$", re.S)


def split_args(s):
    """Split the argument text of a syscall at top-level commas."""
    out, depth, cur, i, inq = [], 0, [], 0, False
    while i < len(s):
        c = s[i]
        if inq:
            cur.append(c)
            if c == "\\":
                cur.append(s[i + 1])
                i += 1
            elif c == '"':
                inq = False
        elif c == '"':
            inq = True
            cur.append(c)
        elif c in "([{<":
            depth += 1
            cur.append(c)
        elif c in ")]}>":
            depth -= 1
            cur.append(c)
        elif c == "," and depth == 0:
            out.append("".join(cur).strip())
            cur = []
        else:
            cur.append(c)
        i += 1
    if cur:
        out.append("".join(cur).strip())
    return out


def unquote(s):
    s = s.strip()
    if s.endswith("..."):
        raise ValueError("truncated string in trace; raise strace -s")
    assert s[0] == '"' and s[-1] == '"', s
    return bytes(s[1:-1], "utf-8").decode("unicode_escape").encode("latin-1").decode("utf-8")


def fd_arg(s):
    """'3</a/b>' -> (3, '/a/b'); 'AT_FDCWD</a>' -> ('AT_FDCWD', '/a')."""
    m = re.match(r"^(-?\w+)(?:<(.*)>)?$", s.strip(), re.S)
    head, path = m.group(1), m.group(2)
    return (int(head) if head.lstrip("-").isdigit() else head), path


def parse(path):
    """Yield (index, pid, name, argtext, retval, retpath, errno) with
    unfinished/resumed pairs joined; also ('exit', pid) records."""
    pending = {}
    recs = []
    with open(path, errors="replace") as f:
        for idx, raw in enumerate(f):
            raw = raw.rstrip("\n")
            m = LINE.match(raw)
            if not m:
                continue
            pid, rest = int(m.group(1)), m.group(2)
            if rest.startswith("+++"):
                recs.append({"i": idx, "pid": pid, "name": "_exit"})
                continue
            if rest.startswith("---"):
                continue
            if rest.endswith("<unfinished ...>"):
                cm = CALL.match(rest)
                pending[pid] = (idx, cm.group(1), cm.group(2)[: -len("<unfinished ...>")].rstrip())
                continue
            rm = RESUMED.match(rest)
            if rm:
                start, name, head = pending.pop(pid)
                assert name == rm.group(1)
                body = head + rm.group(2)
                text = name + "(" + body
            else:
                start, text = idx, rest
            cm = CALL.match(text)
            if not cm:
                continue
            name, tail = cm.group(1), cm.group(2)
            r = RET.search(tail)
            if not r:
                continue
            args = tail[: r.start()]
            rv = r.group(1)
            recs.append({"i": idx, "start": start, "pid": pid, "name": name,
                         "args": split_args(args), "ret": None if rv == "?" else int(rv),
                         "retpath": r.group(2), "err": r.group(3)})
    return recs


class Ofd:
    __slots__ = ("fid", "path", "write", "refs")

    def __init__(self, fid, path, write):
        self.fid, self.path, self.write, self.refs = fid, path, write, 0


class FdTable:
    def __init__(self):
        self.fds = {}  # fd -> [ofd, cloexec]
        self.users = 0


class Volume:
    def __init__(self, snap):
        self.root = snap["root"]
        self.ns = {"": 0}  # relpath -> fid
        self.obj = {0: {"type": "d", "nlink": 2, "writers": 0, "dying": False, "target": None}}
        self.next_fid = 1
        byino = {}
        for e in snap["entries"]:
            if e["ino"] in byino and e["type"] == "f":
                fid = byino[e["ino"]]
            else:
                fid = self.new(e["type"], e["target"])
                byino[e["ino"]] = fid
                self.obj[fid]["nlink"] = e["nlink"] if e["type"] == "f" else 1
            self.ns[e["path"]] = fid
        self.ops = []
        self.unsupported = Counter()

    def new(self, kind, target=None):
        fid = self.next_fid
        self.next_fid += 1
        self.obj[fid] = {"type": kind, "nlink": 1, "writers": 0, "dying": False, "target": target}
        return fid

    def rel(self, path):
        """Path relative to the volume root, or None if outside it."""
        if path is None:
            return None
        if path == self.root:
            return ""
        if path.startswith(self.root + "/"):
            return path[len(self.root) + 1:]
        return None

    def resolve(self, path, follow_last):
        """Lexical resolution that follows symlinks recorded in the volume."""
        path = os.path.normpath(path)
        for _ in range(40):
            r = self.rel(path)
            if r is None or r == "":
                return path
            parts = r.split("/")
            changed = False
            for k in range(len(parts)):
                if k == len(parts) - 1 and not follow_last:
                    break
                sub = "/".join(parts[: k + 1])
                fid = self.ns.get(sub)
                if fid is not None and self.obj[fid]["type"] == "l":
                    tgt = self.obj[fid]["target"]
                    base = os.path.dirname(os.path.join(self.root, sub))
                    newp = tgt if tgt.startswith("/") else os.path.join(base, tgt)
                    path = os.path.normpath(os.path.join(newp, *parts[k + 1:]))
                    changed = True
                    break
            if not changed:
                return path
        return path

    def emit(self, op, **kw):
        kw["op"] = op
        self.ops.append(kw)

    def parent_name(self, rel):
        d, n = os.path.split(rel)
        return self.ns[d], n

    # namespace mutations ------------------------------------------------
    def create(self, rel, kind="f", target=None):
        pfid, name = self.parent_name(rel)
        fid = self.new(kind, target)
        self.ns[rel] = fid
        op = {"f": "create", "d": "mkdir", "l": "symlink"}[kind]
        self.emit(op, pfid=pfid, name=name, fid=fid)
        return fid

    def unlink(self, rel):
        fid = self.ns[rel]
        pfid, name = self.parent_name(rel)
        o = self.obj[fid]
        self.emit("remove", pfid=pfid, name=name, fid=fid, nlink=o["nlink"])
        del self.ns[rel]
        o["nlink"] -= 1
        if o["nlink"] == 0:
            o["dying"] = True

    def rmdir(self, rel):
        fid = self.ns[rel]
        pfid, name = self.parent_name(rel)
        self.emit("rmdir", pfid=pfid, name=name, fid=fid)
        del self.ns[rel]
        self.obj[fid]["dying"] = True

    def remove_tree(self, rel):
        fid = self.ns[rel]
        if self.obj[fid]["type"] == "d":
            kids = sorted((p for p in self.ns if p.startswith(rel + "/")), key=lambda p: -p.count("/"))
            for p in kids:
                if self.obj[self.ns[p]]["type"] == "d":
                    self.rmdir(p)
                else:
                    self.unlink(p)
            self.rmdir(rel)
        else:
            self.unlink(rel)

    def rename(self, src, dst):
        sfid = self.ns[src]
        tfid = self.ns.get(dst)
        if tfid == sfid:
            return
        spfid, sname = self.parent_name(src)
        tpfid, tname = self.parent_name(dst)
        op = {"op": "rename", "spfid": spfid, "sname": sname, "tpfid": tpfid,
              "tname": tname, "fid": sfid}
        if tfid is not None:
            t = self.obj[tfid]
            op["tfid"] = tfid
            op["tdir"] = t["type"] == "d"
            op["tnlink"] = t["nlink"]
            if t["type"] == "d":
                t["dying"] = True
            else:
                t["nlink"] -= 1
                if t["nlink"] == 0:
                    t["dying"] = True
        self.ops.append(op)
        moved = {p: f for p, f in self.ns.items() if p == src or p.startswith(src + "/")}
        for p in moved:
            del self.ns[p]
        if dst in self.ns:
            del self.ns[dst]
        for p, f in moved.items():
            self.ns[dst + p[len(src):]] = f

    def snapshot_equal(self, snap):
        want = {e["path"]: e["type"] for e in snap["entries"]}
        have = {p: self.obj[f]["type"] for p, f in self.ns.items() if p}
        missing = sorted(set(want) - set(have))
        extra = sorted(set(have) - set(want))
        wrongtype = sorted(p for p in set(want) & set(have) if want[p] != have[p])
        return missing, extra, wrongtype


def flagset(s):
    return set(x.strip() for x in s.split("|"))


class Converter:
    def __init__(self, vol, root_pid):
        self.vol = vol
        self.fdt = {}   # pid -> FdTable
        self.cwd = {}   # pid -> [cwd] (list shared under CLONE_FS)
        self.root_pid = root_pid

    def table(self, pid):
        if pid not in self.fdt:
            t = FdTable()
            t.users = 1
            self.fdt[pid] = t
        return self.fdt[pid]

    def release(self, ofd):
        ofd.refs -= 1
        if ofd.refs == 0 and ofd.write and ofd.fid is not None:
            o = self.vol.obj[ofd.fid]
            o["writers"] -= 1
            if o["writers"] == 0 and not o["dying"]:
                self.vol.emit("store", fid=ofd.fid)

    def close_fd(self, t, fd):
        ent = t.fds.pop(fd, None)
        if ent:
            self.release(ent[0])

    def install(self, t, fd, ofd, cloexec):
        self.close_fd(t, fd)
        ofd.refs += 1
        t.fds[fd] = [ofd, cloexec]

    def path_of(self, pid, dirarg, p):
        if p.startswith("/"):
            return os.path.normpath(p)
        if dirarg is None or dirarg[0] == "AT_FDCWD":
            base = dirarg[1] if dirarg and dirarg[1] else self.cwd[pid][0]
        else:
            base = dirarg[1]
        return os.path.normpath(os.path.join(base, p))

    def vrel(self, path, follow_last=False):
        return self.vol.rel(self.vol.resolve(path, follow_last))

    def fid_of_fd(self, pid, fdtext):
        fd, p = fd_arg(fdtext)
        ent = self.table(pid).fds.get(fd)
        if ent and ent[0].fid is not None and not self.vol.obj[ent[0].fid]["dying"]:
            return ent[0].fid
        r = self.vol.rel(p) if p else None
        return self.vol.ns.get(r) if r is not None else None

    def attr(self, kind, fid):
        if fid is not None:
            self.vol.emit(kind, fid=fid)

    def run(self, recs, cwd0):
        self.cwd[self.root_pid] = [cwd0]
        self.table(self.root_pid)
        # clone events act at their start line, everything else at completion
        events = []
        for r in recs:
            if r["name"] in ("clone", "clone3", "fork", "vfork"):
                events.append((r["start"], 0, r))
            else:
                events.append((r["i"], 1, r))
        events.sort(key=lambda e: (e[0], e[1]))
        for _, _, r in events:
            self.step(r)

    def step(self, r):
        pid, name = r["pid"], r["name"]
        if pid not in self.cwd:
            self.cwd[pid] = [self.cwd[self.root_pid][0]]
        if name == "_exit":
            t = self.fdt.pop(pid, None)
            if t:
                t.users -= 1
                if t.users == 0:
                    for fd in list(t.fds):
                        self.close_fd(t, fd)
            return
        a, ret = r["args"], r["ret"]
        if ret is None or ret < 0:
            return
        vol = self.vol
        t = self.table(pid)
        if name in ("clone", "clone3", "fork", "vfork"):
            flags = set()
            if name == "clone":
                for x in a:
                    if x.startswith("flags="):
                        flags = flagset(x[6:])
            elif name == "clone3":
                m = re.search(r"flags=([A-Z_|0-9]+)", a[0])
                flags = flagset(m.group(1)) if m else set()
            child = ret
            if "CLONE_FILES" in flags:
                t.users += 1
                self.fdt[child] = t
            else:
                nt = FdTable()
                nt.users = 1
                for fd, (ofd, ce) in t.fds.items():
                    ofd.refs += 1
                    nt.fds[fd] = [ofd, ce]
                self.fdt[child] = nt
            self.cwd[child] = self.cwd[pid] if "CLONE_FS" in flags else [self.cwd[pid][0]]
            return
        if name in ("execve", "execveat"):
            for fd in [fd for fd, (_, ce) in t.fds.items() if ce]:
                self.close_fd(t, fd)
            return
        if name in ("open", "openat", "openat2", "creat"):
            if name == "creat":
                dirarg, p, fl = None, unquote(a[0]), {"O_WRONLY", "O_CREAT", "O_TRUNC"}
            elif name == "open":
                dirarg, p, fl = None, unquote(a[0]), flagset(a[1])
            elif name == "openat":
                dirarg, p, fl = fd_arg(a[0]), unquote(a[1]), flagset(a[2])
            else:
                dirarg, p = fd_arg(a[0]), unquote(a[1])
                m = re.search(r"flags=([A-Z_|0-9]+)", a[2])
                fl = flagset(m.group(1))
            path = r["retpath"] or self.path_of(pid, dirarg, p)
            rel = vol.rel(path)
            write = bool(fl & {"O_WRONLY", "O_RDWR"})
            fid = None
            if rel is not None:
                if "O_TMPFILE" in fl:
                    vol.unsupported["O_TMPFILE"] += 1
                elif rel not in vol.ns:
                    if "O_CREAT" in fl:
                        fid = vol.create(rel, "f")
                    else:
                        vol.unsupported["open of unknown path"] += 1
                else:
                    fid = vol.ns[rel]
                    if "O_TRUNC" in fl and write and vol.obj[fid]["type"] == "f":
                        vol.emit("store", fid=fid)
                if fid is not None and write and vol.obj[fid]["type"] == "f":
                    vol.obj[fid]["writers"] += 1
                else:
                    write = write and fid is not None and vol.obj[fid]["type"] == "f"
            ofd = Ofd(fid, path, write and fid is not None)
            self.install(t, ret, ofd, "O_CLOEXEC" in fl)
            return
        if name == "close":
            self.close_fd(t, fd_arg(a[0])[0])
            return
        if name == "close_range":
            lo, hi = int(a[0]), int(a[1]) if a[1].isdigit() else 1 << 30
            cloexec = "CLOSE_RANGE_CLOEXEC" in a[2]
            for fd in [fd for fd in t.fds if lo <= fd <= hi]:
                if cloexec:
                    t.fds[fd][1] = True
                else:
                    self.close_fd(t, fd)
            return
        if name in ("dup", "dup2", "dup3"):
            old = fd_arg(a[0])[0]
            ent = t.fds.get(old)
            new = ret
            if ent and new != old:
                self.install(t, new, ent[0], name == "dup3" and "O_CLOEXEC" in a[2])
            elif not ent:
                self.close_fd(t, new)
            return
        if name == "fcntl":
            fd = fd_arg(a[0])[0]
            cmd = a[1]
            ent = t.fds.get(fd)
            if cmd in ("F_DUPFD", "F_DUPFD_CLOEXEC"):
                if ent:
                    self.install(t, ret, ent[0], cmd == "F_DUPFD_CLOEXEC")
                else:
                    self.close_fd(t, ret)
            elif cmd == "F_SETFD" and ent:
                ent[1] = "FD_CLOEXEC" in a[2]
            return
        if name == "chdir":
            self.cwd[pid][0] = self.vol.resolve(self.path_of(pid, None, unquote(a[0])), True)
            return
        if name == "fchdir":
            self.cwd[pid][0] = fd_arg(a[0])[1]
            return
        # path-based mutations --------------------------------------------
        if name in ("unlink", "unlinkat", "rmdir"):
            if name == "unlinkat":
                path = self.path_of(pid, fd_arg(a[0]), unquote(a[1]))
                isdir = "AT_REMOVEDIR" in a[2]
            else:
                path = self.path_of(pid, None, unquote(a[0]))
                isdir = name == "rmdir"
            rel = self.vrel(path)
            if rel is not None and rel in vol.ns:
                vol.rmdir(rel) if isdir else vol.unlink(rel)
            return
        if name in ("mkdir", "mkdirat"):
            path = self.path_of(pid, fd_arg(a[0]) if name == "mkdirat" else None,
                                unquote(a[1] if name == "mkdirat" else a[0]))
            rel = self.vrel(path)
            if rel is not None:
                vol.create(rel, "d")
            return
        if name in ("symlink", "symlinkat"):
            target = unquote(a[0])
            if name == "symlinkat":
                path = self.path_of(pid, fd_arg(a[1]), unquote(a[2]))
            else:
                path = self.path_of(pid, None, unquote(a[1]))
            rel = self.vrel(path)
            if rel is not None:
                vol.create(rel, "l", target)
            return
        if name in ("link", "linkat"):
            if name == "linkat":
                src = self.path_of(pid, fd_arg(a[0]), unquote(a[1]))
                dst = self.path_of(pid, fd_arg(a[2]), unquote(a[3]))
            else:
                src = self.path_of(pid, None, unquote(a[0]))
                dst = self.path_of(pid, None, unquote(a[1]))
            rs, rd = self.vrel(src), self.vrel(dst)
            if rd is not None:
                if rs is not None and rs in vol.ns:
                    fid = vol.ns[rs]
                    pfid, nm = vol.parent_name(rd)
                    vol.ns[rd] = fid
                    vol.obj[fid]["nlink"] += 1
                    vol.emit("link", pfid=pfid, name=nm, fid=fid)
                else:
                    fid = vol.create(rd, "f")
                    vol.emit("store", fid=fid)
            return
        if name in ("rename", "renameat", "renameat2"):
            if name == "rename":
                src = self.path_of(pid, None, unquote(a[0]))
                dst = self.path_of(pid, None, unquote(a[1]))
            else:
                src = self.path_of(pid, fd_arg(a[0]), unquote(a[1]))
                dst = self.path_of(pid, fd_arg(a[2]), unquote(a[3]))
                if name == "renameat2" and "RENAME_EXCHANGE" in a[4]:
                    vol.unsupported["RENAME_EXCHANGE"] += 1
                    return
            rs, rd = self.vrel(src), self.vrel(dst)
            if rs is not None and rd is not None and rs in vol.ns:
                vol.rename(rs, rd)
            elif rs is not None and rs in vol.ns:
                vol.remove_tree(rs)
            elif rd is not None:
                if rd in vol.ns:
                    vol.remove_tree(rd)
                if os.path.isdir(src) or r.get("srcdir"):
                    vol.unsupported["directory renamed into volume"] += 1
                fid = vol.create(rd, "f")
                vol.emit("store", fid=fid)
            return
        if name in ("chmod", "fchmodat", "fchmodat2", "chown", "lchown", "fchownat",
                    "truncate", "utime", "utimes", "futimesat"):
            kind = ("chmod" if "chmod" in name else "chown" if "chown" in name
                    else "store" if name == "truncate" else "utimes")
            if name in ("fchmodat", "fchmodat2", "fchownat", "futimesat"):
                path = self.path_of(pid, fd_arg(a[0]), unquote(a[1]))
            else:
                path = self.path_of(pid, None, unquote(a[0]))
            nofollow = name == "lchown" or (len(a) > 3 and "AT_SYMLINK_NOFOLLOW" in a[-1])
            rel = self.vrel(path, follow_last=not nofollow)
            if rel is not None:
                self.attr(kind, vol.ns.get(rel))
            return
        if name in ("fchmod", "fchown", "ftruncate"):
            kind = {"fchmod": "chmod", "fchown": "chown", "ftruncate": "store"}[name]
            self.attr(kind, self.fid_of_fd(pid, a[0]))
            return
        if name == "utimensat":
            if a[1] == "NULL":
                self.attr("utimes", self.fid_of_fd(pid, a[0]))
            else:
                path = self.path_of(pid, fd_arg(a[0]), unquote(a[1]))
                rel = self.vrel(path, follow_last="AT_SYMLINK_NOFOLLOW" not in a[-1])
                if rel is not None:
                    self.attr("utimes", vol.ns.get(rel))
            return
        if name in ("mknod", "mknodat"):
            path = self.path_of(pid, fd_arg(a[0]) if name == "mknodat" else None,
                                unquote(a[1] if name == "mknodat" else a[0]))
            if self.vrel(path) is not None:
                vol.unsupported["mknod"] += 1


def main(trace, before, after, out, cwd0=None):
    snap0 = json.load(open(before))
    snap1 = json.load(open(after))
    vol = Volume(snap0)
    recs = parse(trace)
    root_pid = recs[0]["pid"]
    conv = Converter(vol, root_pid)
    conv.run(recs, cwd0 or snap0["root"])
    # writers still open at the end of the trace (none expected) are flushed
    missing, extra, wrong = vol.snapshot_equal(snap1)
    with open(out, "w") as f:
        for op in vol.ops:
            f.write(json.dumps(op, separators=(",", ":")) + "\n")
    report = {"ops": len(vol.ops), "by_op": dict(Counter(o["op"] for o in vol.ops)),
              "unsupported": dict(vol.unsupported),
              "namespace_mismatch": {"missing": missing[:20], "extra": extra[:20],
                                     "wrongtype": wrong[:20],
                                     "counts": [len(missing), len(extra), len(wrong)]}}
    return report


if __name__ == "__main__":
    print(json.dumps(main(*sys.argv[1:5])))
