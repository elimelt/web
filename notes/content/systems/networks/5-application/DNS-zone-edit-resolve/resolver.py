"""An independent resolver for the ZoneEditResolve figure.

Three zones (the root, com and example.com) are written as RFC 1035 zone-file
text and parsed here. Authoritative servers answer from their zone as RFC 1034
section 4.3.2 describes for a non-recursive server, and an iterative resolver
follows section 5.3.3 (referrals in NS order, a bailiwick check on glue,
separate lookups of name servers without glue, CNAME restarts at the root,
SERVFAIL when no server is left). Written apart from the figure's model.ts;
the figure's test replays the cases below and compares the result code, the
answer records and every query sent.

Run:  python3 resolver.py > fixtures.json
"""

import json
import random

ZONES = {
    ".": ("a.root-servers.net.", "198.41.0.4", """
.                    NS     a.root-servers.net.
a.root-servers.net.  A      198.41.0.4
com.                 NS     a.gtld-servers.net.
a.gtld-servers.net.  A      192.5.6.30
"""),
    "com.": ("a.gtld-servers.net.", "192.5.6.30", """
com.                 NS     a.gtld-servers.net.
example.com.         NS     ns1.example.com.
ns1.example.com.     A      192.0.2.53
"""),
    "example.com.": ("ns1.example.com.", "192.0.2.53", """
example.com.         NS     ns1.example.com.
ns1.example.com.     A      192.0.2.53
example.com.         A      192.0.2.10
example.com.         MX     10 mail.example.com.
mail.example.com.    A      192.0.2.25
www.example.com.     CNAME  example.com.
"""),
}
ROOT = ("a.root-servers.net.", "198.41.0.4")


def norm(n):
    n = n.strip().lower()
    if n in ("", "."):
        return "."
    return n if n.endswith(".") else n + "."


def parse(text):
    out = []
    for line in text.strip().splitlines():
        owner, rtype, data = line.split(None, 2)
        out.append([owner, rtype, data.strip()])
    return out


def sub(a, b):
    return b == "." or a == b or a.endswith("." + b)


def parent(n):
    i = n.index(".")
    return "." if i == len(n) - 1 else n[i + 1:]


def target(rec):
    data = rec[2].split()[-1] if rec[1] == "MX" else rec[2]
    return norm(data)


class Server:
    def __init__(self, origin, records):
        self.origin = origin
        self.recs = [[norm(o), t, d] for o, t, d in records]

    def cut(self, name):
        chain = []
        n = name
        while n != self.origin and n != ".":
            chain.append(n)
            n = parent(n)
        for n in reversed(chain):
            if any(r[0] == n and r[1] == "NS" for r in self.recs):
                return n
        return None

    def query(self, qname, qtype):
        if not sub(qname, self.origin):
            return ("refused",)
        c = self.cut(qname)
        if c is not None:
            ns = [i for i, r in enumerate(self.recs) if r[0] == c and r[1] == "NS"]
            names = {target(self.recs[i]) for i in ns}
            glue = [i for i, r in enumerate(self.recs) if r[1] in ("A", "AAAA") and r[0] in names]
            return ("referral", c, ns, glue)
        ans, seen, name = [], {qname}, qname
        while True:
            here = [i for i, r in enumerate(self.recs) if r[0] == name]
            exists = bool(here) or any(r[0].endswith("." + name) or (name == "." and r[0] != ".") for r in self.recs)
            if not exists:
                return ("answer", "NXDOMAIN", ans, False)
            hit = [i for i in here if self.recs[i][1] == qtype]
            if hit:
                return ("answer", "NOERROR", ans + hit, False)
            cn = [i for i in here if self.recs[i][1] == "CNAME"]
            if not cn or qtype == "CNAME":
                return ("answer", "NOERROR", ans, True)
            ans.append(cn[0])
            nxt = target(self.recs[cn[0]])
            if not sub(nxt, self.origin) or self.cut(nxt) is not None or nxt in seen:
                return ("answer", "NOERROR", ans, False)
            seen.add(nxt)
            name = nxt


def resolve(zones, qname, qtype):
    servers_by_addr = {}
    for origin, (sname, addr, recs) in zones.items():
        servers_by_addr[addr] = Server(origin, recs)
    log = []
    budget = [40]

    def lookup(qname, qtype, depth):
        seen, chain = {qname}, []
        servers, cut = [ROOT + (None,)], "."
        while True:
            restart = False
            fail = "no server to ask"
            for name, addr, why in servers:
                if budget[0] <= 0:
                    return "SERVFAIL", chain
                if addr is None:
                    if why or depth >= 3:
                        continue
                    rc, ans = lookup(name, "A", depth + 1)
                    a = [r for r in ans if r[1] == "A" and r[0] == ans[-1][0]] if rc == "NOERROR" else []
                    if not a:
                        continue
                    addr = a[0][2].strip()
                budget[0] -= 1
                srv = servers_by_addr.get(addr)
                if srv is None:
                    log.append([depth, addr, "timeout"])
                    continue
                reply = srv.query(qname, qtype)
                if reply[0] == "refused":
                    log.append([depth, addr, "refused"])
                    continue
                if reply[0] == "referral":
                    _, c, ns, glue = reply
                    if not (sub(c, cut) and c != cut and sub(qname, c)):
                        log.append([depth, addr, "lame"])
                        continue
                    log.append([depth, addr, "referral"])
                    nxt = []
                    for i in ns:
                        t = target(srv.recs[i])
                        g = [srv.recs[j] for j in glue if srv.recs[j][0] == t and srv.recs[j][1] == "A" and sub(t, cut)]
                        if g:
                            nxt.append((t, g[0][2].strip(), None))
                        elif sub(t, c):
                            nxt.append((t, None, "needs glue"))
                        else:
                            nxt.append((t, None, None))
                    servers, cut, restart = nxt, c, True
                    break
                _, rcode, idx, nodata = reply
                recs = [srv.recs[i] for i in idx]
                chain += recs
                if rcode == "NXDOMAIN":
                    log.append([depth, addr, "nxdomain"])
                    return "NXDOMAIN", chain
                if recs and recs[-1][1] == qtype:
                    log.append([depth, addr, "answer"])
                    return "NOERROR", chain
                if recs and recs[-1][1] == "CNAME" and not nodata:
                    t = target(recs[-1])
                    if t in seen:
                        log.append([depth, addr, "loop"])
                        return "SERVFAIL", chain
                    if len(chain) > 8:
                        return "SERVFAIL", chain
                    log.append([depth, addr, "cname"])
                    seen.add(t)
                    qname, servers, cut, restart = t, [ROOT + (None,)], ".", True
                    break
                log.append([depth, addr, "nodata"])
                return "NODATA", chain
            if not restart:
                return "SERVFAIL", chain

    rc, chain = lookup(norm(qname), qtype, 0)
    return {"rcode": rc, "answer": chain, "log": log}


NAMES = ["www.example.com.", "example.com.", "mail.example.com.", "a.example.com.", "b.example.com.", "nope.example.com.",
         "ns1.example.com.", "com.", "x.org.", "ns1.example.net.", "deep.www.example.com."]
NS_TARGETS = ["a.gtld-servers.net.", "ns1.example.com.", "ns2.example.com.", "ns1.example.net.", "a.root-servers.net."]
ADDRS = ["192.0.2.53", "192.0.2.99", "192.5.6.30", "198.41.0.4", "192.0.2.10"]
QTYPES = ["A", "A", "A", "MX", "AAAA", "NS", "CNAME"]


def mutate(zones, rng):
    origin = rng.choice(list(zones))
    sname, addr, recs = zones[origin]
    k = rng.random()
    if k < 0.25 and recs:
        recs.pop(rng.randrange(len(recs)))
    elif k < 0.45:
        ns = [r for r in recs if r[1] == "NS"]
        if ns:
            rng.choice(ns)[2] = rng.choice(NS_TARGETS)
    elif k < 0.6:
        a = [r for r in recs if r[1] == "A"]
        if a:
            rng.choice(a)[2] = rng.choice(ADDRS)
    elif k < 0.8:
        recs.append([rng.choice(["www", "a", "b", "mail", "deep.www"]) + ".example.com.", "CNAME", rng.choice(NAMES)])
    elif k < 0.9:
        recs.append([rng.choice(["ns2.example.com.", "ns1.example.net.", "a.gtld-servers.net."]), "A", rng.choice(ADDRS)])
    else:
        recs.append([rng.choice(["example.com.", "com."]), "NS", rng.choice(NS_TARGETS)])


def main():
    rng = random.Random(1034)
    base = {o: (s, a, parse(t)) for o, (s, a, t) in ZONES.items()}
    cases = []
    named = [
        ("default", []),
        ("no glue for ns1.example.com in com", [("com.", "del", 2)]),
        ("example.com delegated to a .com server", [("com.", "set", 1, "a.gtld-servers.net.")]),
        ("glue points nowhere", [("com.", "set", 2, "192.0.2.99")]),
        ("no A record at example.com", [("example.com.", "del", 2)]),
    ]
    for label, edits in named:
        zones = json.loads(json.dumps(base))
        for e in edits:
            recs = zones[e[0]][2]
            if e[1] == "del":
                recs.pop(e[2])
            else:
                recs[e[2]][2] = e[3]
        for q in NAMES:
            for t in ["A", "MX", "NS"]:
                cases.append({"label": label, "zones": zones, "qname": q, "qtype": t, **resolve(zones, q, t)})
    loop = json.loads(json.dumps(base))
    loop["example.com."][2] += [["a.example.com.", "CNAME", "b.example.com."], ["b.example.com.", "CNAME", "a.example.com."]]
    cases.append({"label": "CNAME loop", "zones": loop, "qname": "a.example.com.", "qtype": "A", **resolve(loop, "a.example.com.", "A")})
    for _ in range(600):
        zones = json.loads(json.dumps(base))
        for _ in range(rng.randint(1, 4)):
            mutate(zones, rng)
        q, t = rng.choice(NAMES), rng.choice(QTYPES)
        cases.append({"label": "random", "zones": zones, "qname": q, "qtype": t, **resolve(zones, q, t)})
    print(json.dumps(cases, separators=(",", ":")))


if __name__ == "__main__":
    main()
