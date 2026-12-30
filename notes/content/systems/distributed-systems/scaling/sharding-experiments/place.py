"""Three ways to find a key's server. Every client runs one of them."""

import hashlib
from bisect import bisect_left


def h(text):
    digest = hashlib.md5(text.encode()).digest()
    return int.from_bytes(digest[:8], "big")


def by_count(key, servers):
    return servers[h(key) % len(servers)]


def by_table(key, table):
    return table[h(key) % len(table)]


def points_of(servers, each):
    return sorted((h(f"{s}#{i}"), s)
                  for s in servers
                  for i in range(each))


def by_names(key, points):
    at = bisect_left(points, (h(key),))
    return points[at % len(points)][1]
