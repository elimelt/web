"""Reference for the CodaCmlShell figure: shell sessions run through cml.py.

Usage: python3 shell_ref.py shell-sessions.json.gz [count] [seed]

A second implementation, written separately from the figure's TypeScript, of
the figure's shell (write, touch, chmod, chown, mkdir, mv, ln, rm, rmdir on a
small hoarded tree), of the reintegration check against changes another
client made at the server, and a generator of random sessions. Each session's
commands are parsed into Venus operations, logged by cml.CML with the
optimizations on and off, and validated. The output lists, per session, the
index of the first command the shell rejects (or null), the surviving records
as [seq, op, fid], the unoptimized record count, and the conflicts as
[seq, kind].
"""
import gzip
import json
import random
import re
import sys

from cml import CML

HOARD = [(0, "doc", 1, "d"), (1, "notes.txt", 2, "f"), (1, "todo.txt", 3, "f"),
         (0, "src", 4, "d"), (4, "main.c", 5, "f")]
HOARDED = {h[2]: h for h in HOARD}
NAME = re.compile(r"^[A-Za-z0-9._~-]{1,24}$")


class Shell:
    def __init__(self):
        self.ent = {(d, n): f for d, n, f, _ in HOARD}   # (dir, name) -> fid
        self.kind = {0: "d", **{f: k for _, _, f, k in HOARD}}
        self.links = {f: 1 for _, _, f, k in HOARD if k == "f"}
        self.nxt = 10

    def walk(self, path):
        parts = [p for p in path.split("/") if p not in ("", ".")]
        if not parts or ".." in parts:
            return None
        d = 0
        for p in parts[:-1]:
            f = self.ent.get((d, p))
            if f is None or self.kind[f] != "d":
                return None
            d = f
        if not NAME.match(parts[-1]):
            return None
        return d, parts[-1], self.ent.get((d, parts[-1]))

    def new(self, k):
        f = self.nxt
        self.nxt += 1
        self.kind[f] = k
        if k == "f":
            self.links[f] = 1
        return f

    def run(self, line):
        """Return the operations for one command, or None if it is rejected."""
        w = line.split()
        if not w:
            return None
        c, a = w[0], w[1:]
        if c in ("write", "touch"):
            if len(a) != 1 or (r := self.walk(a[0])) is None:
                return None
            d, n, f = r
            if f is not None:
                if self.kind[f] == "d":
                    return None
                return [{"op": "store" if c == "write" else "utimes", "fid": f}]
            f = self.new("f")
            self.ent[(d, n)] = f
            return [{"op": "create", "pfid": d, "name": n, "fid": f}, {"op": "store", "fid": f}]
        if c in ("chmod", "chown"):
            if len(a) not in (1, 2) or (r := self.walk(a[-1])) is None or r[2] is None:
                return None
            return [{"op": c, "fid": r[2]}]
        if c == "mkdir":
            if len(a) != 1 or (r := self.walk(a[0])) is None or r[2] is not None:
                return None
            f = self.new("d")
            self.ent[(r[0], r[1])] = f
            return [{"op": "mkdir", "pfid": r[0], "name": r[1], "fid": f}]
        if c == "rm":
            if len(a) != 1 or (r := self.walk(a[0])) is None or r[2] is None or self.kind[r[2]] == "d":
                return None
            d, n, f = r
            nl = self.links[f]
            del self.ent[(d, n)]
            self.links[f] -= 1
            return [{"op": "remove", "pfid": d, "name": n, "fid": f, "nlink": nl}]
        if c == "rmdir":
            if len(a) != 1 or (r := self.walk(a[0])) is None or r[2] is None or self.kind[r[2]] != "d":
                return None
            d, n, f = r
            if any(dd == f for dd, _ in self.ent):
                return None
            del self.ent[(d, n)]
            return [{"op": "rmdir", "pfid": d, "name": n, "fid": f}]
        if c == "ln":
            if len(a) != 2 or (s := self.walk(a[0])) is None or s[2] is None or self.kind[s[2]] == "d":
                return None
            if (t := self.walk(a[1])) is None or t[2] is not None:
                return None
            self.ent[(t[0], t[1])] = s[2]
            self.links[s[2]] += 1
            return [{"op": "link", "pfid": t[0], "name": t[1], "fid": s[2]}]
        if c == "mv":
            if len(a) != 2 or (s := self.walk(a[0])) is None or s[2] is None:
                return None
            if (t := self.walk(a[1])) is None:
                return None
            sd, sn, sf = s
            td, tn, tf = t
            if tf is not None and self.kind[tf] == "d" and tf != sf:
                td, tn = tf, sn
                tf = self.ent.get((td, tn))
            if (td, tn) == (sd, sn):
                return None
            isdir = self.kind[sf] == "d"
            if isdir:
                d = td
                while d != 0:
                    if d == sf:
                        return None
                    d = next(dd for (dd, _), ff in self.ent.items() if ff == d)
                if d == sf:
                    return None
            op = {"op": "rename", "spfid": sd, "sname": sn, "tpfid": td, "tname": tn, "fid": sf}
            if tf is not None:
                if tf == sf:
                    return None
                tdir = self.kind[tf] == "d"
                if tdir != isdir:
                    return None
                if tdir and any(dd == tf for dd, _ in self.ent):
                    return None
                op.update({"tfid": tf, "tdir": tdir, "tnlink": 0 if tdir else self.links[tf]})
                if not tdir:
                    self.links[tf] -= 1
                del self.ent[(td, tn)]
            del self.ent[(sd, sn)]
            self.ent[(td, tn)] = sf
            return [op]
        return None


def reintegrate(recs, events):
    stored, removed, attr, names, grown = set(), set(), set(), set(), set()
    for e in events:
        if e["kind"] == "store":
            stored.add(e["fid"])
        elif e["kind"] == "attr":
            attr.add(e["fid"])
        elif e["kind"] == "create":
            names.add((e["pfid"], e["name"]))
            grown.add(e["pfid"])
        else:
            stack = [e["fid"]]
            while stack:
                f = stack.pop()
                removed.add(f)
                stack += [h[2] for h in HOARD if h[0] == f]
    out = []
    for r in recs:
        a, op, f = r.args, r.op, r.args["fid"]
        kind = None
        if op in ("store", "utimes", "chown", "chmod"):
            if f in HOARDED:
                if f in removed:
                    kind = "update/remove"
                elif HOARDED[f][3] == "f":
                    kind = "update/update" if f in stored else None
                elif op != "store" and f in attr:
                    kind = "attributes"
        elif op in ("create", "mkdir", "symlink", "link"):
            if a["pfid"] in removed or (op == "link" and f in removed):
                kind = "update/remove"
            elif (a["pfid"], a["name"]) in names:
                kind = "name"
        elif op in ("remove", "rmdir"):
            if f in HOARDED:
                if f in removed:
                    kind = "gone"
                elif f in stored or (op == "rmdir" and (f in grown or f in attr)):
                    kind = "remove/update"
        elif op == "rename":
            if (f in HOARDED and f in removed) or a["spfid"] in removed or a["tpfid"] in removed:
                kind = "update/remove"
            elif (a["tpfid"], a["tname"]) in names:
                kind = "name"
        if kind:
            out.append([r.seq, kind])
    return out


PATHS = ["doc/notes.txt", "doc/todo.txt", "doc/a", "doc/b", "src/main.c", "src/a", "tmp", "tmp/a",
         "tmp/b", "doc/tmp", "a", "b", "src", "doc", "doc/tmp/a", "src/x", "nope/a", "doc/notes.txt/x"]


def random_command(rng):
    c = rng.choice(["write", "write", "write", "touch", "chmod", "chown", "mkdir", "mv", "mv",
                        "ln", "rm", "rm", "rmdir", "bogus"])
    if c in ("mv", "ln"):
        return f"{c} {rng.choice(PATHS)} {rng.choice(PATHS)}"
    if c == "chmod" and rng.random() < 0.5:
        return f"chmod 644 {rng.choice(PATHS)}"
    return f"{c} {rng.choice(PATHS)}"


def random_session(rng):
    """Mostly accepted commands; one session in four ends with a rejected one."""
    import copy
    sh, cmds = Shell(), []
    for _ in range(rng.randint(4, 30)):
        for _ in range(50):
            line = random_command(rng)
            if copy.deepcopy(sh).run(line) is not None:
                sh.run(line)
                cmds.append(line)
                break
    if rng.random() < 0.25:
        for _ in range(50):
            line = random_command(rng)
            if copy.deepcopy(sh).run(line) is None:
                cmds.append(line)
                break
    events = []
    for e in [{"kind": "store", "fid": 2}, {"kind": "store", "fid": 3}, {"kind": "remove", "fid": 3},
              {"kind": "attr", "fid": 1}, {"kind": "store", "fid": 5}, {"kind": "remove", "fid": 4},
              {"kind": "create", "pfid": 1, "name": "a"}, {"kind": "create", "pfid": 0, "name": "tmp"},
              {"kind": "create", "pfid": 4, "name": "a"}, {"kind": "create", "pfid": 0, "name": "b"},
              {"kind": "create", "pfid": 1, "name": "b"}]:
        if rng.random() < 0.3:
            events.append(e)
    return cmds, events


def run(cmds, events):
    sh = Shell()
    ops, rejected = [], None
    for i, line in enumerate(cmds):
        got = sh.run(line)
        if got is None:
            rejected = i
            break
        ops += got
    opt, plain = CML(True), CML(False)
    for op in ops:
        opt.apply(op)
        plain.apply(op)
    surv = opt.surviving()
    return {"rejected": rejected, "surviving": [[r.seq, r.op, r.args["fid"]] for r in surv],
            "plain": len(plain.surviving()), "conflicts": reintegrate(surv, events)}


def main(out, count=400, seed=7):
    rng = random.Random(seed)
    sessions = []
    for _ in range(count):
        cmds, events = random_session(rng)
        res = run(cmds, events)
        sessions.append({"cmds": cmds, "events": events, **res})
    with gzip.open(out, "wt") as f:
        json.dump(sessions, f, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1], *(int(x) for x in sys.argv[2:4]))
