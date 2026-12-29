#!/usr/bin/env python3
"""The kernel's capability check across user namespaces (cap_capable_helper in
security/commoncap.c), compared with what setns returned for 8 callers
and 3 targets, as nscap.c recorded it."""
import json, os
from dataclasses import dataclass


@dataclass(eq=False)
class Namespace:
    parent: "Namespace | None"
    owner: int            # the uid that made it, as the host counts
    depth: int = 0


@dataclass
class Caller:
    ns: Namespace
    uid: int
    caps: frozenset


def allowed(caller, target, cap):
    ns = target
    while True:
        if ns is caller.ns:
            return cap in caller.caps
        if ns.depth <= caller.ns.depth:
            return False
        if ns.parent is caller.ns and ns.owner == caller.uid:
            return True
        ns = ns.parent


if __name__ == "__main__":
    host = Namespace(None, 0)
    u1 = Namespace(host, 1000, 1)
    targets = {"U1": u1, "U2": Namespace(u1, 1000, 2), "W": Namespace(host, 0, 1)}
    every, none = frozenset({"CAP_SYS_ADMIN"}), frozenset()
    callers = {
        "root in init": Caller(host, 0, every),
        "root in init without CAP_SYS_ADMIN": Caller(host, 0, none),
        "UID 1000 in init": Caller(host, 1000, none),
        "UID 1001 in init": Caller(host, 1001, none),
        "root in U1": Caller(u1, 1000, every),
        "root in U1 without CAP_SYS_ADMIN": Caller(u1, 1000, none),
        "root in U2": Caller(targets["U2"], 1000, every),
        "root in W": Caller(targets["W"], 100000, every),
    }
    here = os.path.dirname(os.path.abspath(__file__))
    checked = 0
    for line in open(f"{here}/nscap.jsonl"):
        r = json.loads(line)
        if r["test"] != "setns" or r["errno"] == 22:    # EINVAL: already in that one
            continue
        got = allowed(callers[r["subject"]], targets[r["target"]], "CAP_SYS_ADMIN")
        assert got == (r["errno"] == 0), r
        checked += 1
    print(f"{checked} recorded results agree")
