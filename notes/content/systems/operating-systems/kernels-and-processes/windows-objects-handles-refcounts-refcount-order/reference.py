"""Independent model of the object manager's two counts, for the
refcount-order figure's test.

For every permutation of the seven events, with and without OBJ_PERMANENT,
and for every subset of events left out in the default order, it replays the
events and records each step's status, handle count, reference count and
whether the name is present. It writes a SHA-256 digest of all runs over the
permutations, and a sample of explicit runs, to fixture.json.

Rules (from the note): opening or creating a handle adds a handle and a
reference; closing one removes both; ObReferenceObjectByHandle adds a
reference (and needs a valid handle); ObDereferenceObject removes one. The
name is removed when the handle count reaches 0 unless the object is
permanent; the object is freed when the reference count reaches 0. An
OBJ_PERMANENT object carries one extra reference of the object manager's.
"""
import hashlib
import itertools
import json
import random

EVENTS = ["create", "kref", "bopen", "bclose", "aclose", "kuse", "kderef"]


class Obj:
    def __init__(self):
        self.exists = False
        self.freed = False
        self.handle_count = 0
        self.pointer_count = 0
        self.has_name = False


def run(order, off=frozenset(), permanent=False):
    o = Obj()
    holds = {"A": False, "B": False, "K": False}
    out = []

    def release(handle):
        if handle:
            o.handle_count -= 1
        o.pointer_count -= 1
        if o.handle_count == 0 and not permanent:
            o.has_name = False
        if o.pointer_count == 0:
            o.freed = True
            o.has_name = False

    for e in order:
        st = "ok"
        if e in off:
            st = "off"
        elif e == "create":
            o.exists, o.has_name = True, True
            o.handle_count, o.pointer_count = 1, 2 if permanent else 1
            holds["A"] = True
        elif e == "bopen":
            if o.exists and not o.freed and o.has_name:
                o.handle_count += 1
                o.pointer_count += 1
                holds["B"] = True
            else:
                st = "fail"
        elif e in ("aclose", "bclose"):
            who = "A" if e == "aclose" else "B"
            if not holds[who]:
                st = "fail"
            elif o.freed:
                st = "uaf"
                holds[who] = False
            else:
                holds[who] = False
                release(True)
        elif e == "kref":
            if not holds["A"]:
                st = "fail"
            elif o.freed:
                st = "uaf"
            else:
                o.pointer_count += 1
                holds["K"] = True
        elif e == "kuse":
            if not o.exists:
                st = "fail"
            elif o.freed:
                st = "uaf"
            elif not holds["K"]:
                st = "warn"
        elif e == "kderef":
            if not o.exists:
                st = "fail"
            elif o.freed:
                st = "uaf"
            elif not holds["K"]:
                st = "over"
                release(False)
            else:
                holds["K"] = False
                release(False)
        h = 0 if o.freed else o.handle_count
        r = 0 if o.freed else o.pointer_count
        out.append(f"{e}:{st}:{h}:{r}:{int(o.has_name)}:{int(o.freed)}")
    return ",".join(out)


def main():
    digest = hashlib.sha256()
    count = 0
    for permanent in (False, True):
        for perm in itertools.permutations(EVENTS):
            digest.update((run(perm, frozenset(), permanent) + "\n").encode())
            count += 1
    rng = random.Random(24)
    samples = []
    for _ in range(150):
        order = EVENTS[:]
        rng.shuffle(order)
        off = sorted(e for e in EVENTS if rng.random() < 0.2)
        permanent = rng.random() < 0.3
        samples.append({"order": order, "off": off, "permanent": permanent, "trace": run(order, frozenset(off), permanent)})
    subsets = []
    for mask in range(1 << len(EVENTS)):
        off = [e for i, e in enumerate(EVENTS) if mask >> i & 1]
        for permanent in (False, True):
            subsets.append({"off": off, "permanent": permanent, "trace": run(EVENTS, frozenset(off), permanent)})
    with open("fixture.json", "w") as f:
        json.dump({"permutations": count, "digest": digest.hexdigest(), "samples": samples, "subsets": subsets}, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
