"""What resolver.py leaves out: the messages. Needs dnspython (2.6.1 used)."""
import random
import socket

import dns.flags
import dns.message
import dns.rcode
import dns.rdatatype

from cache import Record


def send(server, name, kind="A"):
    """One query over UDP, recursion not asked for; the parsed reply."""
    q = dns.message.make_query(name, kind, flags=0)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.bind(("0.0.0.0", random.randrange(1024, 65536)))
        s.connect((server, 53))
        s.settimeout(2)
        s.send(q.to_wire())
        r = dns.message.from_wire(s.recv(4096))
    if not q.is_response(r):
        raise OSError("not the reply to this query")
    return r


def section(rrsets):
    return [
        Record(rr.name.to_text().lower(), rr.ttl, dns.rdatatype.to_text(rr.rdtype), d.to_text())
        for rr in rrsets
        for d in rr
    ]


def ask(server, name):
    """The records of the reply. "Nothing" becomes a record of type NONE,
    with the time RFC 2308 gives it."""
    r = send(server, name)
    if r.rcode() not in (dns.rcode.NOERROR, dns.rcode.NXDOMAIN):
        raise OSError(f"{server} says {dns.rcode.to_text(r.rcode())}")
    records = section(r.answer + r.authority + r.additional)
    out = []
    for x in records:
        if x.type == "SOA":
            ttl = min(x.ttl, int(x.data.split()[-1]))
            out.append(Record(name, ttl, "NONE", x.name))
        else:
            out.append(x)
    return out
