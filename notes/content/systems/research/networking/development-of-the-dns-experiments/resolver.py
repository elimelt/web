"""An iterative resolver with a TTL cache, driven by a virtual clock.

It resolves each lookup of a scenario by sending real DNS queries over UDP to
the servers of authserver.py, starting from the root hint and following
referrals, CNAMEs and the stub's search list. Time does not pass during a
lookup; between lookups the clock jumps to the lookup's start time, so TTLs
count down by the scenario's schedule. Only A queries are sent.

Cache modes: "none" keeps nothing between resolutions; "positive" caches
referrals and answers; "full" also caches NXDOMAIN and NODATA for
min(SOA TTL, SOA MINIMUM) seconds (RFC 2308 section 5).

The figure's model in quartz-site/plugins/mdx/src/components/dns-resolve/
implements the same resolver separately; its test replays this script's output.
"""
import socket

import dns.message
import dns.name
import dns.rcode
import dns.rdatatype

from authserver import LOOPBACK, ZONES

ROOT_HINT = ("a.root-servers.net.", "198.41.0.4")
ZONE_OF_ADDR = {addr: origin for origin, addr in ZONES.values()}


class Resolver:
    def __init__(self, port, mode):
        self.port, self.mode = port, mode
        self.cache = {}  # key -> (expires, value)
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.settimeout(2)

    def get(self, key, now):
        hit = self.cache.get(key)
        if hit and now < hit[0]:
            return hit[1]
        self.cache.pop(key, None)
        return None

    def put(self, store, key, now, ttl, value):
        store[key] = (now + ttl, value)

    def ask(self, addr, qname):
        q = dns.message.make_query(qname, dns.rdatatype.A)
        q.flags = 0  # iterative: recursion not desired
        self.sock.sendto(q.to_wire(), (LOOPBACK[addr], self.port))
        data, _ = self.sock.recvfrom(4096)
        return dns.message.from_wire(data)

    def resolve(self, qname, now, events):
        """Resolve qname A. Returns ("answer", addr) or ("nxdomain"|"nodata", None)."""
        # In mode "none", a scratch cache lives for this one resolution only.
        store = self.cache if self.mode != "none" else {}
        lookup = (lambda k: self.get(k, now)) if self.mode != "none" else (lambda k: store.get(k, (0, None))[1])
        name = qname
        for _ in range(16):
            neg = lookup(("neg", name))
            if neg:
                events.append({"kind": "hit", "name": name, "record": neg})
                return neg, None
            a = lookup(("A", name))
            if a:
                events.append({"kind": "hit", "name": name, "record": f"A {a}"})
                return "answer", a
            c = lookup(("CNAME", name))
            if c:
                events.append({"kind": "hit", "name": name, "record": f"CNAME {c}"})
                name = c
                continue
            # Closest enclosing zone with a known server.
            n = dns.name.from_text(name)
            zone, addr = ".", ROOT_HINT[1]
            while n != dns.name.root:
                d = lookup(("NS", n.to_text()))
                if d:
                    zone, addr = n.to_text(), d[1]
                    break
                n = n.parent()
            r = self.ask(addr, name)
            ev = {"kind": "query", "zone": zone, "server": addr, "name": name}
            events.append(ev)
            if r.rcode() == dns.rcode.NXDOMAIN or (not r.answer and r.authority and r.authority[0].rdtype == dns.rdatatype.SOA):
                soa = r.authority[0]
                ttl = min(soa.ttl, soa[0].minimum)
                kind = "nxdomain" if r.rcode() == dns.rcode.NXDOMAIN else "nodata"
                ev.update(response=kind, ttl=ttl)
                if self.mode == "full":
                    self.put(store, ("neg", name), now, ttl, kind)
                return kind, None
            if not r.answer:  # referral
                ns = r.authority[0]
                child = ns.name.to_text()
                glue = r.additional[0]
                ev.update(response="referral", child=child, ns=ns[0].target.to_text(), glue=glue[0].address, ttl=ns.ttl)
                self.put(store, ("NS", child), now, ns.ttl, (ns[0].target.to_text(), glue[0].address))
                continue
            recs = []
            for rr in r.answer:
                if rr.rdtype == dns.rdatatype.CNAME:
                    recs.append({"name": rr.name.to_text(), "type": "CNAME", "data": rr[0].target.to_text(), "ttl": rr.ttl})
                    self.put(store, ("CNAME", rr.name.to_text()), now, rr.ttl, rr[0].target.to_text())
                else:
                    recs.append({"name": rr.name.to_text(), "type": "A", "data": rr[0].address, "ttl": rr.ttl})
                    self.put(store, ("A", rr.name.to_text()), now, rr.ttl, rr[0].address)
            ev.update(response="answer", records=recs)
            # Continue from the end of the chain the server returned.
            last = recs[-1]
            if last["type"] == "A":
                return "answer", last["data"]
            name = last["data"]
        raise RuntimeError("CNAME chain too long")

    def snapshot(self, now):
        out = []
        for key, (exp, val) in sorted(self.cache.items(), key=lambda kv: (kv[0][0], kv[0][1])):
            if now < exp:
                out.append({"key": list(key), "left": exp - now, "value": list(val) if isinstance(val, tuple) else val})
        return out


def candidates(name, search, ndots):
    """The names glibc's stub tries, in order (as recorded in search_list.json)."""
    if name.endswith("."):
        return [name]
    absolute = name + "."
    expanded = [f"{name}.{d}." for d in search]
    return [absolute] + expanded if name.count(".") >= ndots else expanded + [absolute]


def run(port, scenario, mode):
    res = Resolver(port, mode)
    out = []
    for i, lk in enumerate(scenario["lookups"]):
        now = lk["t"]
        events, result = [], None
        for cand in candidates(lk["name"], scenario.get("search", []), scenario.get("ndots", 1)):
            ev = []
            kind, addr = res.resolve(cand, now, ev)
            for e in ev:
                e["try"] = cand
            events.extend(ev)
            if kind == "answer":
                result = {"name": cand, "address": addr}
                break
        out.append({"lookup": i, "t": now, "name": lk["name"], "events": events, "result": result,
                    "cache_after": res.snapshot(now)})
    return out
