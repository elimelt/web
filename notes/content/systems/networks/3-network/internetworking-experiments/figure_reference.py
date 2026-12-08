"""Independent reference for the LpmTrie figure.

Computes, for the figure's routing table and a set of addresses, the longest
matching prefix (linear scan with the ipaddress module), the number of nodes a
binary trie lookup visits, and the number of nodes a path-compressed trie
lookup visits, without building either trie:

* binary trie: one node per bit of every prefix, so a lookup visits the root
  plus one node per bit for as long as some prefix agrees with the address,
  i.e. 1 + max over prefixes of min(len, common leading bits);
* path-compressed trie: its nodes are the root, every prefix, and every point
  where two prefixes diverge. A lookup visits each such node that the address
  matches, plus one more node if it reaches a child that does not match.

Writes the figure's test fixture:
    python3 figure_reference.py ../../../../../quartz-site/plugins/mdx/test/lpm-trie.fixture.json
"""
import ipaddress, json, random, sys

TABLE = [
    "0.0.0.0/0", "145.128.0.0/10", "145.128.0.0/16", "145.128.0.0/17", "145.128.0.0/20",
    "145.128.13.0/26", "145.128.14.0/27", "145.128.14.248/29", "145.128.128.0/17",
    "145.129.0.0/16", "145.131.128.0/19",
]
NETS = [ipaddress.ip_network(p) for p in TABLE]


def bits(n, length):
    return format(int(n), "032b")[:length]


def lcp(a, b):
    k = 0
    while k < min(len(a), len(b)) and a[k] == b[k]:
        k += 1
    return k


def pc_nodes():
    pre = {bits(n.network_address, n.prefixlen) for n in NETS}
    nodes = set(pre) | {""}
    pl = sorted(pre)
    for i, a in enumerate(pl):
        for b in pl[i + 1:]:
            k = lcp(a, b)
            if k < len(a) and k < len(b):  # they diverge at bit k
                nodes.add(a[:k])
    return nodes


NODES = pc_nodes()


def reference(addr):
    ab = format(int(addr), "032b")
    match = None
    cands = []
    for n in sorted(NETS, key=lambda n: n.prefixlen):
        if addr in n:
            cands.append(str(n))
            match = str(n)
    binary = 1 + max(min(n.prefixlen, lcp(ab, bits(n.network_address, n.prefixlen))) for n in NETS)
    on_path = sorted((s for s in NODES if ab.startswith(s)), key=len)
    last = on_path[-1]
    below = len(last) < 32 and any(len(s) > len(last) and s[: len(last) + 1] == ab[: len(last) + 1] for s in NODES)
    return {"addr": str(addr), "match": match, "candidates": cands, "binaryVisits": binary,
            "pcVisits": len(on_path) + (1 if below else 0)}


def main(out):
    rng = random.Random(2014)
    addrs = ["145.128.14.250", "145.128.14.9", "145.128.200.1", "145.129.7.7", "145.131.200.7",
             "192.0.2.1", "0.0.0.0", "255.255.255.255", "145.128.14.255", "145.128.14.247",
             "145.128.15.255", "145.131.159.255", "145.131.160.0", "10.0.0.1"]
    for _ in range(300):  # addresses near the table's prefixes, where the cases differ
        n = rng.choice(NETS[1:])
        addrs.append(str(ipaddress.ip_address(int(n.network_address) + rng.randrange(4 * n.num_addresses) % 2**32)))
    for _ in range(100):
        addrs.append(str(ipaddress.ip_address(rng.getrandbits(32))))
    cases = [reference(ipaddress.ip_address(a)) for a in addrs]
    nodes = sorted(NODES, key=lambda s: (s.ljust(32, "0"), len(s)))
    fixture = {"table": TABLE,
               "pcNodes": [f"{ipaddress.ip_address(int(s.ljust(32, '0'), 2))}/{len(s)}" for s in nodes],
               "cases": cases}
    with open(out, "w") as f:
        json.dump(fixture, f, separators=(",", ":"))
    print(f"{len(cases)} cases, {len(NODES)} path-compressed nodes -> {out}")


if __name__ == "__main__":
    main(sys.argv[1])
