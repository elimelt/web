"""A made-up company of 30 machines, as a program.

Every machine is an object with the secrets that it accepts and the
secrets that were left on it. Nothing here talks to a network or a real login:
the secrets are strings made up in this file.
"""
from itertools import combinations

CHANGES = ["own", "refuse", "visits", "gate", "out"]
SERVERS = ["directory", "updates", "backup", "files",
           "payroll", "shop", "database", "log"]
ADMINS = {"admin-a": "m-a", "admin-b": "m-b"}
LAPTOPS = [f"l{i}" for i in range(1, 21)]
# Laptops on which an administrator signed in last month, with a
# session that is still open.
VISITS = {"l4": "admin-a", "l13": "admin-a", "l11": "admin-b", "l18": "admin-b"}


class Machine:
    def __init__(self, name):
        self.name = name
        self.kind = ("laptop" if name in LAPTOPS else
                     "server" if name in SERVERS else "admin")
        self.accepts = set()  # secrets that give control of it
        self.kept = set()     # secrets left here by a sign-in
        self.runs = []        # machines that obey what it hands out


def build(changes=()):
    """The company with some of the five changes made."""
    m = {n: Machine(n) for n in LAPTOPS + list(ADMINS.values()) + SERVERS}
    for n, x in m.items():
        # The laptops were set up from one image, with one local
        # password. So was Updates, which began as a spare laptop.
        same = x.kind == "laptop" or n == "updates"
        local = f"local:{'image' if same and 'own' not in changes else n}"
        x.accepts.add(local)
        x.kept.add(local)
        x.accepts |= {f"account:{a}" for a in ADMINS}
        if x.kind == "laptop":
            x.accepts.add(f"account:staff-{n}")
            x.kept.add(f"account:staff-{n}")
        if x.kind == "server":
            x.accepts.add("account:backup")
            x.kept |= {"account:backup"} | {f"account:{a}" for a in ADMINS}
    for a, own in ADMINS.items():
        m[own].kept.add(f"account:{a}")
    if "visits" not in changes:
        for laptop, a in VISITS.items():
            m[laptop].kept.add(f"account:{a}")
    for giver in ("directory", "updates"):
        m[giver].runs = [x for x in m if x != giver]
    return m


# With "refuse", these take no connection from a laptop.
REFUSE_LAPTOPS = ["laptop", "admin"]


def lets_in(src, dst, secret, changes):
    """Does dst give control to this secret, used from src?"""
    if "refuse" in changes and src.kind == "laptop":
        if dst.kind in REFUSE_LAPTOPS:
            return False
    backup = (src.name == "backup" and dst.kind == "server"
              and secret == "account:backup")
    if "gate" in changes and dst.kind == "server":
        if src.kind != "admin" and not backup:
            return False
    if "out" in changes and src.kind == "server":
        if not backup:
            return False
    return secret in dst.accepts


def takes(src, dst, secrets, changes):
    return dst.name in src.runs or any(
        lets_in(src, dst, s, changes) for s in secrets)


def reach(start, changes=()):
    company = build(changes)
    held, before = {start}, set()
    while held != before:
        before = set(held)
        secrets = set()
        for name in before:
            secrets |= company[name].kept
        for name in before:
            src = company[name]
            for dst in company.values():
                if takes(src, dst, secrets, changes):
                    held.add(dst.name)
    return held


def subsets():
    for k in range(len(CHANGES) + 1):
        yield from combinations(CHANGES, k)
