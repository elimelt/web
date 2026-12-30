"""What glibc sends for one getaddrinfo() call when some of the names exist.
Writes search_hits.json.

search_list.py recorded lookups in which every name failed. Here a small name
server in a network namespace answers yes for the names in EXISTS, and writes
down each question in the order in which it came.

  python3 search_hits.py       as root

Needs iproute2 and dnspython. The namespace gets its own resolv.conf through
/etc/netns, which `ip netns exec` puts in place of the machine's.
"""
import json
import os
import shutil
import socket
import subprocess
import sys

import dns.flags
import dns.message
import dns.rcode
import dns.rrset

HERE = os.path.dirname(os.path.abspath(__file__))
NS = "dnsdev-search"
MACHINES = {
    "pod": {"search": ["default.svc.cluster.local", "svc.cluster.local", "cluster.local"], "ndots": 5},
    "laptop": {"search": ["corp.example.com"], "ndots": 1},
}
EXISTS = ["www.example.com.", "example.com.", "wiki.corp.example.com.", "api.default.svc.cluster.local.", "api.shop.svc.cluster.local."]
NAMES = ["www.example.com", "www.example.com.", "wwww.example.com", "example.com", "wiki", "api", "api.shop", "api.shop.svc",
         "api.shop.svc.cluster.local", "printr", "a.b.c.d.e.f", "wiki.corp", "api.shop.", "WWW.example.com"]


def inside(which):
    sh = lambda *c: subprocess.run(c, check=True)
    sh("ip", "link", "set", "lo", "up")
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind(("127.0.0.1", 53))
    out = []
    for name in NAMES:
        p = subprocess.Popen([sys.executable, "-I", f"{HERE}/lookup.py", name, "unspec"], stdout=subprocess.PIPE, text=True)
        asked = []
        s.settimeout(0.05)
        while True:
            try:
                data, peer = s.recvfrom(4096)
            except TimeoutError:
                if p.poll() is not None:
                    break
                continue
            q = dns.message.from_wire(data)
            r = dns.message.make_response(q)
            qname = q.question[0].name.to_text()
            kind = dns.rdatatype.to_text(q.question[0].rdtype)
            yes = qname.lower() in EXISTS
            if yes and kind == "A":
                r.answer.append(dns.rrset.from_text(qname, 60, "IN", "A", "203.0.113.80"))
            elif not yes:
                r.set_rcode(dns.rcode.NXDOMAIN)
            s.sendto(r.to_wire(), peer)
            asked.append(f"{qname} {kind} {'yes' if yes else 'no'}")
        out.append({"machine": which, "name": name, "result": p.stdout.read().strip(), "asked": asked})
    print(json.dumps(out))


def main():
    if sys.argv[1:]:
        return inside(sys.argv[1])
    all_ = []
    for which, m in MACHINES.items():
        os.makedirs(f"/etc/netns/{NS}", exist_ok=True)
        with open(f"/etc/netns/{NS}/resolv.conf", "w") as f:
            f.write(f"nameserver 127.0.0.1\nsearch {' '.join(m['search'])}\noptions ndots:{m['ndots']}\n")
        subprocess.run(["ip", "netns", "add", NS], check=True)
        try:
            r = subprocess.run(["ip", "netns", "exec", NS, sys.executable, os.path.abspath(__file__), which], check=True, capture_output=True, text=True)
            all_ += json.loads(r.stdout)
        finally:
            subprocess.run(["ip", "netns", "del", NS], check=True)
            shutil.rmtree(f"/etc/netns/{NS}")
    with open(f"{HERE}/search_hits.json", "w") as f:
        json.dump({"glibc": os.confstr("CS_GNU_LIBC_VERSION"), "machines": MACHINES, "exists": EXISTS, "lookups": all_}, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main()
