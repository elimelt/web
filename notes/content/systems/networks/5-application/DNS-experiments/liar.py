"""The server of example.org, run by somebody dishonest.

Asked for www.example.org it gives the right answer and adds records about
other people's names. Asked for anything else, as it will be by a resolver
that believed those, it says that the name is at its own address.

  python3 liar.py ADDRESS PIDFILE
"""
import os
import socket
import sys

import dns.flags
import dns.message
import dns.rrset

MINE = "198.51.100.77"
REPLY = {
    "answer": [("www.example.org.", 3600, "A", "203.0.113.91")],
    "authority": [
        ("example.org.", 86400, "NS", "ns1.example.org."),
        ("com.", 172800, "NS", "ns1.example.org."),
    ],
    "additional": [
        ("ns1.example.org.", 86400, "A", MINE),
        ("www.example.com.", 86400, "A", MINE),
    ],
}


def reply_to(query):
    r = dns.message.make_response(query)
    r.flags |= dns.flags.AA
    name = query.question[0].name.to_text().lower()
    kind = query.question[0].rdtype
    if name == "www.example.org." and kind == 1:
        for section, records in REPLY.items():
            for owner, ttl, rtype, data in records:
                rr = dns.rrset.from_text(owner, ttl, "IN", rtype, data)
                getattr(r, section).append(rr)
    elif kind == 1:
        rr = dns.rrset.from_text(name, 86400, "IN", "A", MINE)
        r.answer.append(rr)
    return r


if __name__ == "__main__":
    with open(sys.argv[2], "w") as f:
        f.write(str(os.getpid()))
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind((sys.argv[1], 53))
    while True:
        data, peer = s.recvfrom(4096)
        s.sendto(reply_to(dns.message.from_wire(data)).to_wire(), peer)
