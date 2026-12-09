"""Coda client modify log (CML) with Venus's log optimizations.

A line-by-line port of the emulation routines in coda-src/venus/vol_cml.cc
(cmusatyalab/coda, master as of 2026-12): reintvol::LogStore, LogUtimes,
LogChown, LogChmod, LogCreate, LogRemove, LogLink, LogRename, LogMkdir,
LogRmdir, LogSymlink, and the side effects in cmlent::cancel. Records that
are frozen for an in-progress reintegration are not modelled: the log is
built entirely while disconnected.

Usage: python3 cml.py OPS.jsonl [--no-opts]   prints a JSON summary
"""
import json
import sys
from collections import Counter

FID_FIELDS = {
    "store": ("fid",), "utimes": ("fid",), "chown": ("fid",), "chmod": ("fid",),
    "create": ("pfid", "fid"), "remove": ("pfid", "fid"), "link": ("pfid", "fid"),
    "rename": ("spfid", "tpfid", "fid"), "mkdir": ("pfid", "fid"),
    "rmdir": ("pfid", "fid"), "symlink": ("pfid", "fid"),
}


class Rec:
    __slots__ = ("op", "args", "seq", "alive")

    def __init__(self, op, args, seq):
        self.op, self.args, self.seq, self.alive = op, args, seq, True

    def refs(self, fid):
        return any(self.args[k] == fid for k in FID_FIELDS[self.op])


class CML:
    def __init__(self, opts=True):
        self.opts = opts
        self.log = []       # all records ever appended, in commit order
        self.seq = 0
        self.cancelled = Counter()

    # cml_iterator(CML, order, fid, prelude)
    def it(self, fid, order, prelude=None):
        recs = [r for r in self.log if r.alive and r.refs(fid)]
        if order == "abort":
            recs.reverse()
        if prelude is not None:
            recs = recs[recs.index(prelude) + 1:]
        return recs

    def append(self, op, **args):
        r = Rec(op, args, self.seq)
        self.seq += 1
        self.log.append(r)
        return r

    def cancel(self, m):
        """cmlent::cancel: remove m, possibly cancelling a dependent record."""
        if m.op == "store":
            post = next((x for x in self.it(m.args["fid"], "commit", m) if x.op == "chmod"), None)
            if post:
                pre = next((x for x in self.it(m.args["fid"], "abort", m) if x.op == "chmod"), None)
                if pre:
                    self.cancel(pre)
        elif m.op == "chown":
            post = next((x for x in self.it(m.args["fid"], "commit", m) if x.op == "store"), None)
            if post:
                pre = next((x for x in self.it(m.args["fid"], "abort", m) if x.op == "store"), None)
                if pre:
                    self.cancel(pre)
        # The MakeDir case in vol_cml.cc looks for stores on u_chown.Fid, a
        # union alias of the parent directory's fid; directories have no
        # store records, so it never cancels anything and is omitted.
        m.alive = False
        self.cancelled[m.op] += 1
        return 1

    def restart_loop(self, fid, pick):
        """The do { scan newest-first; cancel one; } while (cancelled) idiom."""
        while True:
            state = {}
            victim = None
            for m in self.it(fid, "abort"):
                if pick(m, state):
                    victim = m
                    break
            if victim is None:
                return
            self.cancel(victim)

    # emulation routines ---------------------------------------------------
    def store(self, fid):
        if self.opts:
            def pick(m, st):
                if m.op == "store":
                    return "chown" not in st
                if m.op == "utimes":
                    return True
                if m.op == "chown":
                    st.setdefault("chown", m)
                return False
            self.restart_loop(fid, pick)
        self.append("store", fid=fid)

    def utimes(self, fid):
        if self.opts:
            self.restart_loop(fid, lambda m, st: m.op == "utimes")
        self.append("utimes", fid=fid)

    def chown(self, fid):
        if self.opts:
            self.restart_loop(fid, lambda m, st: m.op == "chown")
        self.append("chown", fid=fid)

    def chmod(self, fid):
        if self.opts:
            def pick(m, st):
                if m.op == "store":
                    st.setdefault("store", m)
                    return False
                return m.op == "chmod" and "store" not in st
            self.restart_loop(fid, pick)
        self.append("chmod", fid=fid)

    def create(self, pfid, name, fid):
        self.append("create", pfid=pfid, name=name, fid=fid)

    def symlink(self, pfid, name, fid):
        self.append("symlink", pfid=pfid, name=name, fid=fid)

    def mkdir(self, pfid, name, fid):
        self.append("mkdir", pfid=pfid, name=name, fid=fid)

    def link(self, pfid, name, fid):
        self.append("link", pfid=pfid, name=name, fid=fid)

    def remove(self, pfid, name, fid, nlink):
        created = False
        if self.opts and nlink == 1:
            first = self.it(fid, "commit")
            created = bool(first) and first[0].op in ("create", "symlink")

            def pick(m, st):
                if m.op in ("store", "utimes", "chown", "chmod"):
                    return True
                if m.op in ("create", "remove", "link", "rename", "symlink"):
                    return created
                return False
            self.restart_loop(fid, pick)
            if created:
                self.cancelled["remove"] += 1
                return
        self.append("remove", pfid=pfid, name=name, fid=fid)

    def rmdir(self, pfid, name, fid):
        created = dependent = False
        if self.opts:
            first = self.it(fid, "commit")
            created = bool(first) and first[0].op == "mkdir"
            if created:
                for m in self.it(fid, "abort"):
                    if m.op in ("create", "remove", "link", "rmdir", "symlink"):
                        dependent = True
                    elif m.op == "rename" and m.args["fid"] != fid:
                        dependent = True
                    elif m.op == "mkdir" and m.args["pfid"] == fid:
                        dependent = True
                    if dependent:
                        break

            def pick(m, st):
                if m.op in ("utimes", "chown", "chmod"):
                    return True
                if m.op in ("create", "remove", "link", "rename", "mkdir", "rmdir", "symlink"):
                    return created and not dependent
                return False
            self.restart_loop(fid, pick)
            if created and not dependent:
                self.cancelled["rmdir"] += 1
                return
        self.append("rmdir", pfid=pfid, name=name, fid=fid)

    def rename(self, spfid, sname, tpfid, tname, fid, tfid=None, tdir=False, tnlink=0):
        if tfid is not None:
            if tdir:
                self.rmdir(tpfid, tname, tfid)
            else:
                self.remove(tpfid, tname, tfid, tnlink)
        self.append("rename", spfid=spfid, sname=sname, tpfid=tpfid, tname=tname, fid=fid)

    def apply(self, op):
        a = dict(op)
        kind = a.pop("op")
        getattr(self, kind)(**a)

    def surviving(self):
        return [r for r in self.log if r.alive]


def summarize(ops, opts=True):
    c = CML(opts)
    for op in ops:
        c.apply(op)
    surv = c.surviving()
    return {"appended": len(c.log), "surviving": len(surv),
            "surviving_by_op": dict(Counter(r.op for r in surv)),
            "cancelled_by_op": dict(c.cancelled)}


def load(path):
    import gzip
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt") as f:
        return [json.loads(line) for line in f if line.strip()]


if __name__ == "__main__":
    ops = load(sys.argv[1])
    print(json.dumps(summarize(ops, opts="--no-opts" not in sys.argv)))
