#!/usr/bin/env python3
"""dnsstub.py LOG: a stub DNS server on 127.0.0.53:53 (UDP and TCP) that logs every query
(name and type) to LOG. It answers names under cluster.local that it knows (KNOWN) and the
absolute name example.org. with an A record, and NXDOMAIN for everything else, which is
what a cluster DNS server returns for a search-path expansion that matches nothing.
Used by dns.sh to count the queries glibc's resolver sends under a pod's resolv.conf."""
import socket, socketserver, struct, sys, threading

KNOWN = {"web.default.svc.cluster.local.": "10.96.0.10", "api.example.org.": "192.0.2.10"}
LOG = open(sys.argv[1], "a", buffering=1)
TYPES = {1: "A", 28: "AAAA"}


def answer(q):
    qid, flags, qd = struct.unpack("!HHH", q[:6])
    i, labels = 12, []
    while q[i]:
        labels.append(q[i + 1:i + 1 + q[i]].decode()); i += 1 + q[i]
    name = ".".join(labels) + "."
    qtype = struct.unpack("!H", q[i + 1:i + 3])[0]
    LOG.write(f"{name} {TYPES.get(qtype, qtype)}\n")
    question = q[12:i + 5]
    ip = KNOWN.get(name)
    if ip and qtype == 1:
        rr = b"\xc0\x0c" + struct.pack("!HHIH", 1, 1, 30, 4) + socket.inet_aton(ip)
        return struct.pack("!HHHHHH", qid, 0x8180, 1, 1, 0, 0) + question + rr
    rcode = 0 if ip else 3  # NOERROR/no data for AAAA of a known name, NXDOMAIN otherwise
    return struct.pack("!HHHHHH", qid, 0x8180 | rcode, 1, 0, 0, 0) + question


class U(socketserver.BaseRequestHandler):
    def handle(self):
        data, sock = self.request
        sock.sendto(answer(data), self.client_address)


socketserver.ThreadingUDPServer.allow_reuse_address = True
srv = socketserver.ThreadingUDPServer(("127.0.0.53", 53), U)
srv.serve_forever()
