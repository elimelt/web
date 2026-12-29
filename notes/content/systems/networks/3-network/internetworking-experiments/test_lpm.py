"""lpm.py against the plain rule, spelled out with the ipaddress module.

    python3 test_lpm.py      (with table2014.txt from get_tables.sh it also checks the full table)
"""
import ipaddress, os, random
from lpm import insert, paint, read, walk

rng = random.Random(4)


def narrowest(routes, addr):
    a = ipaddress.ip_address(addr)
    hits = [(net.num_addresses, hop) for net, hop in routes if a in net]
    return min(hits)[1] if hits else None


def check(nets, addrs, reference):
    routes = [(int(n.network_address), n.prefixlen, hop) for n, hop in nets]
    rng.shuffle(routes)
    root = {}
    for r in routes:
        insert(root, *r)
    cells = paint(routes)
    for a in addrs:
        want = reference(a)
        assert walk(root, a) == want == read(cells, a), (str(ipaddress.ip_address(a)), want)


def net(a, l):
    return ipaddress.ip_network((a, l), strict=False)


for trial in range(3):
    base = rng.getrandbits(32)
    pool = {net(base ^ rng.getrandbits(rng.randrange(1, 32)), rng.randrange(0 if trial else 1, 33)) for _ in range(300)}
    nets = [(n, i) for i, n in enumerate(sorted(pool))]
    addrs = [0, 2**32 - 1] + [rng.getrandbits(32) for _ in range(300)]
    for n, _ in nets:  # both edges of every route, and one step outside
        lo, hi = int(n[0]), int(n[-1])
        addrs += [lo, hi, max(lo - 1, 0), min(hi + 1, 2**32 - 1)]
    check(nets, addrs, lambda a: narrowest(nets, a))
print("random tables: ok")

if os.path.exists("table2014.txt"):
    nets = [(ipaddress.ip_network(l.strip()), i) for i, l in enumerate(open("table2014.txt"))]
    where = {(int(n[0]), n.prefixlen): i for n, i in nets}

    def by_length(a):
        for l in range(32, -1, -1):
            hit = where.get((a >> (32 - l) << (32 - l), l))
            if hit is not None:
                return hit

    addrs = [int(n[0]) + rng.randrange(n.num_addresses) for n, _ in rng.sample(nets, 20000)] + [rng.getrandbits(32) for _ in range(20000)]
    check(nets, addrs, by_length)
    print(f"2014 table, {len(nets):,} routes: ok")
