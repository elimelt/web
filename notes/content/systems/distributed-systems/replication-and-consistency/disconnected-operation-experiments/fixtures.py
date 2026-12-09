"""Random operation sessions and their logs under cml.py, for the figure's tests.

Usage: python3 fixtures.py reference-sessions.json.gz [count] [seed]
Each session starts from a small hoarded tree (a directory with three files)
and applies 12 to 40 random operations that are valid on the namespace:
attribute updates, stores, creates, removes, hard links in one directory,
renames (also over existing names), mkdir and rmdir of empty directories.
"""
import gzip
import json
import random
import sys

from cml import CML


def session(rng):
    # fid 0 is the root, 1 is a hoarded directory, 2..4 hoarded files
    ns = {(0, "d"): 1, (1, "a"): 2, (1, "b"): 3, (1, "c"): 4}
    kind = {0: "d", 1: "d", 2: "f", 3: "f", 4: "f"}
    nlink = {2: 1, 3: 1, 4: 1}
    nxt = 10
    ops = []
    for _ in range(rng.randint(12, 40)):
        files = [(k, f) for k, f in ns.items() if kind[f] == "f"]
        dirs = [0] + [f for f in ns.values() if kind[f] == "d"]
        empty = [(k, f) for k, f in ns.items() if kind[f] == "d" and not any(p == f for p, _ in ns)]
        r = rng.random()
        if files and r < 0.45:
            (_, _), f = rng.choice(files)
            ops.append({"op": rng.choice(["store", "store", "store", "chmod", "chown", "utimes"]), "fid": f})
        elif r < 0.6:
            d = rng.choice(dirs)
            name = rng.choice("pqrstu")
            if (d, name) in ns:
                continue
            f, nxt = nxt, nxt + 1
            ns[(d, name)] = f
            kind[f] = "f"
            nlink[f] = 1
            ops.append({"op": "create", "pfid": d, "name": name, "fid": f})
        elif files and r < 0.72:
            (d, name), f = rng.choice(files)
            ops.append({"op": "remove", "pfid": d, "name": name, "fid": f, "nlink": nlink[f]})
            del ns[(d, name)]
            nlink[f] -= 1
        elif files and r < 0.84:
            (d, name), f = rng.choice(files)
            td = rng.choice(dirs)
            tname = rng.choice("abpqrs")
            if (td, tname) == (d, name):
                continue
            tf = ns.get((td, tname))
            if tf is not None and kind[tf] == "d":
                continue
            op = {"op": "rename", "spfid": d, "sname": name, "tpfid": td, "tname": tname, "fid": f}
            if tf is not None:
                if tf == f:
                    continue
                op.update({"tfid": tf, "tdir": False, "tnlink": nlink[tf]})
                nlink[tf] -= 1
            del ns[(d, name)]
            ns[(td, tname)] = f
            ops.append(op)
        elif files and r < 0.89:
            (d, name), f = rng.choice(files)
            lname = rng.choice("xyz")
            if (d, lname) in ns:
                continue
            ns[(d, lname)] = f
            nlink[f] += 1
            ops.append({"op": "link", "pfid": d, "name": lname, "fid": f})
        elif r < 0.95:
            d = rng.choice(dirs)
            name = rng.choice("mn")
            if (d, name) in ns:
                continue
            f, nxt = nxt, nxt + 1
            ns[(d, name)] = f
            kind[f] = "d"
            ops.append({"op": "mkdir", "pfid": d, "name": name, "fid": f})
        elif empty:
            (d, name), f = rng.choice(empty)
            del ns[(d, name)]
            ops.append({"op": "rmdir", "pfid": d, "name": name, "fid": f})
    return ops


def run(ops, opts):
    c = CML(opts)
    for op in ops:
        c.apply(op)
    return {"surviving": [[r.seq, r.op, r.args["fid"]] for r in c.surviving()],
            "appended": len(c.log), "cancelled": sum(c.cancelled.values())}


def main(out, count=150, seed=1):
    rng = random.Random(seed)
    sessions = []
    for _ in range(count):
        ops = session(rng)
        sessions.append({"ops": ops, "opt": run(ops, True), "plain": run(ops, False)})
    with gzip.open(out, "wt") as f:
        json.dump(sessions, f, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1], *(int(x) for x in sys.argv[2:4]))
