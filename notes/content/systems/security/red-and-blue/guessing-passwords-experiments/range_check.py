"""Asking whether a password is on a leaked list without saying which one.

The "leaked list" is made up here: 40,000 strings of two invented syllables and
a number. Prefixes are 2 hex digits long, not 5, because the list is small.
Run: python3 range_check.py > range_check.txt
"""
import hashlib
from collections import defaultdict

PREFIX = 2


def digest(password):
    return hashlib.sha1(password.encode()).hexdigest()


# The service keeps endings, by how they start.
def buckets(leaked):
    by_prefix = defaultdict(set)
    for password in leaked:
        d = digest(password)
        start, ending = d[:PREFIX], d[PREFIX:]
        by_prefix[start].add(ending)
    return by_prefix


def is_leaked(password, ask):
    d = digest(password)
    start, ending = d[:PREFIX], d[PREFIX:]
    # Only the start leaves our server.
    return ending in ask(start)


if __name__ == "__main__":
    a, b = ["zub", "kel", "mor", "tig"], ["ran", "vex", "pol", "dum", "sif"]
    leaked = {f"{x}{y}{i}" for x in a for y in b for i in range(2000)}
    service = buckets(leaked)
    heard = []

    def ask(prefix):
        heard.append(prefix)
        return service[prefix]

    for password in ("zubvex17", "zubvex17 and a lamp"):
        found = is_leaked(password, ask)
        assert found == (password in leaked)
        print(f"{password!r}: on the list: {found}. The service heard {heard[-1]!r} "
              f"and sent {len(service[heard[-1]])} endings.")
    assert all(is_leaked(p, ask) for p in sorted(leaked)[::997])
