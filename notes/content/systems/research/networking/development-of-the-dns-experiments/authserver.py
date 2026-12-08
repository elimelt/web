"""Authoritative name servers for the illustrative zones, over UDP on loopback.

Each zone file in zones/ is served by its own socket. The documentation
address of a zone's server (from the glue in the parent zone) is mapped to a
loopback address, 127.53.0.k, all on one port. Answers follow the lookup
algorithm of RFC 1034 section 4.3.2 for a server that holds one zone and no
cache: a referral for names below a delegation, the RRset or CNAME for a name
that exists, NODATA for a name without the type, NXDOMAIN otherwise; negative
answers carry the zone's SOA in the authority section (RFC 2308).

Usage: python3 authserver.py PORT   (runs until killed)
"""
import os
import socket
import sys
import threading

import dns.flags
import dns.message
import dns.name
import dns.rcode
import dns.rdatatype
import dns.rrset
import dns.zone

HERE = os.path.dirname(os.path.abspath(__file__))
# zone file -> (origin, documentation address of its server)
ZONES = {
    "root.zone": (".", "198.41.0.4"),
    "com.zone": ("com.", "192.0.2.1"),
    "net.zone": ("net.", "192.0.2.2"),
    "org.zone": ("org.", "192.0.2.3"),
    "example.com.zone": ("example.com.", "198.51.100.1"),
    "example.net.zone": ("example.net.", "198.51.100.2"),
    "example.org.zone": ("example.org.", "198.51.100.3"),
}
LOOPBACK = {addr: f"127.53.0.{i + 1}" for i, (_, addr) in enumerate(ZONES.values())}


def load_zones():
    out = {}
    for fname, (origin, addr) in ZONES.items():
        z = dns.zone.from_file(os.path.join(HERE, "zones", fname), origin=origin, relativize=False)
        out[addr] = z
    return out


def answer(zone: dns.zone.Zone, q: dns.message.Message) -> dns.message.Message:
    r = dns.message.make_response(q)
    r.flags &= ~dns.flags.RA
    question = q.question[0]
    qname, qtype = question.name, question.rdtype
    origin = zone.origin
    soa = zone.find_rrset(origin, dns.rdatatype.SOA)
    if not qname.is_subdomain(origin):
        r.set_rcode(dns.rcode.REFUSED)
        return r
    # Walk down from the apex: a node below the apex with NS records is a cut.
    labels = qname.relativize(origin).labels if qname != origin else ()
    for depth in range(1, len(labels) + 1):
        node_name = dns.name.Name(labels[len(labels) - depth :]).concatenate(origin)
        ns = zone.get_rrset(node_name, dns.rdatatype.NS)
        if ns is not None:
            r.authority.append(ns)
            for rd in ns:
                glue = zone.get_rrset(rd.target, dns.rdatatype.A)
                if glue is not None:
                    r.additional.append(glue)
            return r
    r.flags |= dns.flags.AA
    name = qname
    while True:
        node = zone.get_node(name)
        if node is None:
            # An empty non-terminal (a name with descendants) exists without data.
            exists = any(n.is_subdomain(name) for n in zone.nodes.keys())
            if not exists:
                if name == qname:
                    r.set_rcode(dns.rcode.NXDOMAIN)
                r.authority.append(soa)
                return r
        cname = zone.get_rrset(name, dns.rdatatype.CNAME) if node is not None else None
        if cname is not None and qtype != dns.rdatatype.CNAME:
            r.answer.append(cname)
            target = cname[0].target
            if target.is_subdomain(origin):
                name = target
                continue
            return r
        rrset = zone.get_rrset(name, qtype) if node is not None else None
        if rrset is None:
            r.authority.append(soa)  # NODATA
            return r
        r.answer.append(rrset)
        return r


def serve(addr, zone, port):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind((LOOPBACK[addr], port))
    while True:
        data, peer = s.recvfrom(4096)
        q = dns.message.from_wire(data)
        s.sendto(answer(zone, q).to_wire(), peer)


def main():
    port = int(sys.argv[1])
    for addr, zone in load_zones().items():
        threading.Thread(target=serve, args=(addr, zone, port), daemon=True).start()
    print("ready", flush=True)
    threading.Event().wait()


if __name__ == "__main__":
    main()
