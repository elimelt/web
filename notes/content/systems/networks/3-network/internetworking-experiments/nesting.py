"""How many routes of the 2014 table lie inside another one, and whose.

    python3 nesting.py ipasn_20140513.dat.gz      (after get_tables.sh)
"""
import gzip, ipaddress, sys

rows = [l.split() for l in gzip.open(sys.argv[1], "rt") if l[0] != ";"]
origin = {}
for prefix, asn in rows:
    net = ipaddress.ip_network(prefix)
    origin[int(net[0]), net.prefixlen] = asn

inside = same = 0
for (start, length), asn in origin.items():
    for l in range(length - 1, -1, -1):  # the narrowest route around this one
        around = origin.get((start >> (32 - l) << (32 - l), l))
        if around is not None:
            inside += 1
            same += around == asn
            break
n = len(origin)
print(f"{n} routes, {inside} inside another ({inside / n:.1%}); same origin as the route around them: {same} ({same / inside:.1%})")
