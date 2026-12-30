"""A table as Bigtable keeps it: files that never change,
and rows that name them. Run this file to test it."""

from copy import deepcopy
from itertools import count

number = count(1)  # a new name for each file
files = {}  # name -> {row: value}, sorted, never changed
log = []  # every write, in order
# One tablet at first. Its key is the last row it may hold.
meta = {"~": {"files": [], "redo": 0}}
memory = {"~": {}}  # recent writes, lost in a crash


def home(row):
    return min(end for end in meta if row <= end)


def write(row, value):
    """A value of None deletes the row."""
    log.append((row, value))
    memory[home(row)][row] = value


def read(row):
    end = home(row)
    old_to_new = [files[f] for f in meta[end]["files"]]
    for part in [memory[end], *old_to_new[::-1]]:
        if row in part:
            return part[row]


def flush(end):
    name = next(number)
    files[name] = dict(sorted(memory[end].items()))
    meta[end]["files"].append(name)
    meta[end]["redo"] = len(log)
    memory[end] = {}


def split(end, at):
    meta[at] = deepcopy(meta[end])
    recent = memory[end].items()
    memory[at] = {r: v for r, v in recent if r <= at}
    memory[end] = {r: v for r, v in recent if r > at}


def recover(end):
    redo = log[meta[end]["redo"]:]
    memory[end] = {r: v for r, v in redo if home(r) == end}


def sweep():
    named = {f for t in meta.values() for f in t["files"]}
    for f in files.keys() - named:
        del files[f]


def merge(end):
    cells = {}
    # Oldest file first, so newer values win.
    for f in meta[end]["files"]:
        for row, value in files[f].items():
            if home(row) == end:
                cells[row] = value
    # None marks a deleted row. Nothing older is left.
    live = {r: v for r, v in cells.items() if v is not None}
    name = next(number)
    files[name] = dict(sorted(live.items()))
    meta[end]["files"] = [name]


def test(seed):
    import random

    rng = random.Random(seed)
    for thing in (files, log, meta, memory):
        thing.clear()
    meta["~"], memory["~"] = {"files": [], "redo": 0}, {}
    truth, seen = {}, set()
    for step in range(400):
        row = f"{rng.randrange(300):03d}"
        end = rng.choice(list(meta))
        op = rng.choices(["write", "delete", "flush", "split", "crash", "merge", "sweep"], [22, 8, 4, 1, 3, 2, 3])[0]
        if op == "write":
            write(row, step)
            truth[row] = step
        elif op == "delete":
            write(row, None)
            truth.pop(row, None)
        elif op == "flush":
            flush(end)
        elif op == "split" and len(meta) < 12 and row not in meta:
            before = dict(files)
            split(home(row), row)
            assert files == before
        elif op == "crash":
            before = dict(files)
            memory[end] = None
            recover(end)
            assert files == before
        elif op == "merge" and meta[end]["files"]:
            merge(end)
            assert None not in files[meta[end]["files"][0]].values()
        elif op == "sweep":
            sweep()
        seen.add(op)
        assert all(read(r) == truth.get(r) for r in map("{:03d}".format, range(300)))
    return seen


if __name__ == "__main__":
    for seed in range(25):
        ops = test(seed)
        assert len(ops) == 7
    print("25 random histories: every read matched the plain dict")
