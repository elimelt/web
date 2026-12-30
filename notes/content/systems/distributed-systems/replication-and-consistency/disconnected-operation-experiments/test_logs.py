"""Checks of short_log.py and cml.py.

1. On random sessions without chmod, chown and utimes, both leave the same log.
2. On random sessions of every kind, replaying the short log on the folders as
   they were at the start gives the same tree, the same files with new contents
   and the same objects with a new mode or owner as replaying the full log.

Usage: python3 test_logs.py [sessions]
"""
import random
import sys

import short_log
from cml import CML
from fixtures import session

START = {(0, "d"): 1, (1, "a"): 2, (1, "b"): 3, (1, "c"): 4}


def short(ops):
    log = []
    for o in ops:
        op, f = o["op"], o["fid"]
        if op == "store":
            short_log.save(log, f)
        elif op == "remove" and o["nlink"] == 1:
            short_log.rm(log, o["pfid"], o["name"], f)
        elif op == "rmdir":
            short_log.rmdir(log, o["pfid"], o["name"], f)
        elif op == "rename":
            if "tfid" in o:
                if o["tnlink"] == 1:
                    short_log.rm(log, o["tpfid"], o["tname"], o["tfid"])
                else:
                    log.append(("remove", o["tfid"], o["tpfid"], o["tname"]))
            log.append(("rename", f, o["spfid"], o["sname"], o["tpfid"], o["tname"]))
        else:
            log.append((op, f, o["pfid"], o["name"]))
    return log


def flat(r):
    a = r.args
    if r.op == "rename":
        return (r.op, a["fid"], a["spfid"], a["sname"], a["tpfid"], a["tname"])
    return (r.op, a["fid"]) + ((a["pfid"], a["name"]) if "pfid" in a else ())


def replay(recs, last_store):
    """The server's tree after the records. A store carries the file's final
    contents, because the log only points at the cached copy."""
    tree, attrs = dict(START), {}
    for r in recs:
        a = r.args
        if r.op == "rename":
            assert tree.pop((a["spfid"], a["sname"])) == a["fid"]
            assert (a["tpfid"], a["tname"]) not in tree
            tree[(a["tpfid"], a["tname"])] = a["fid"]
        elif r.op in ("remove", "rmdir"):
            assert tree.pop((a["pfid"], a["name"])) == a["fid"]
            assert not any(p == a["fid"] for p, _ in tree)
        elif r.op in ("create", "link", "mkdir"):
            assert (a["pfid"], a["name"]) not in tree
            tree[(a["pfid"], a["name"])] = a["fid"]
        else:
            attrs[(a["fid"], r.op)] = last_store if r.op == "store" else r.seq
    live = set(tree.values())
    # The time a file carries is that of its last store or utimes.
    return tree, {k: v for k, v in attrs.items() if k[0] in live and k[1] != "utimes"}


def main(n):
    rng, plain, same = random.Random(7), 0, 0
    for _ in range(n):
        ops = session(rng)
        full, opt = CML(False), CML(True)
        for o in ops:
            full.apply(o)
            opt.apply(o)
        a, b = replay(full.log, "final"), replay(opt.surviving(), "final")
        strip = lambda t: (t[0], set(t[1]))
        assert strip(a) == strip(b), ops
        same += 1
        ops = [o for o in ops if o["op"] not in ("chmod", "chown", "utimes")]
        opt = CML(True)
        for o in ops:
            opt.apply(o)
        assert [flat(r) for r in opt.surviving()] == short(ops), ops
        plain += 1
    print(f"{plain} sessions: short_log.py leaves the log of cml.py")
    print(f"{same} sessions: the short log rebuilds the tree of the full log")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 2000)
