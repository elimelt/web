"""How much one signed "no such name" is worth to a resolver that uses it for
its neighbours too (RFC 8198). Writes gaps.json.

A root zone with the names of tlds.txt is signed with NSEC records and served
by NSD. Unbound, with validation on, is asked for random names of 7 to 15
letters, no two alike, once with aggressive-nsec off and once with it on. The
queries that reach the root are counted.

  python3 gaps.py [names]       as root

Needs nsd, unbound (NSD and UNBOUND name them if they aren't on PATH),
tcpdump, iproute2, dnspython and cryptography.
"""
import bisect
import json
import os
import random
import re
import shutil
import string
import subprocess
import sys
import time

import dns.dnssec
import dns.message
import dns.name
import dns.query
import dns.rcode
import dns.zone
from cryptography.hazmat.primitives.asymmetric import ec

from replay import HERE, NSD, UNBOUND, listen, sh

NS = "dnsdev-gaps"
RUN = "/tmp/dnsdev-gaps"
ROOT = "198.41.0.4"
AT = [1, 10, 100, 300, 1000, 3000]


def tlds():
    with open(f"{HERE}/tlds.txt") as f:
        return [line.strip() for line in f if not line.startswith("#")]


def probes(n):
    """Different names, none of them a top-level domain."""
    rng, taken, out = random.Random(8198), set(tlds()), []
    while len(out) < n:
        p = "".join(rng.choices(string.ascii_lowercase, k=rng.randint(7, 15)))
        if p not in taken:
            taken.add(p)
            out.append(p)
    return out


def signed_root():
    """The zone's text, and its key as Unbound wants to be given it."""
    lines = [f". 86400 IN SOA a.root-servers.net. x. 1 1800 900 604800 86400",
             ". 518400 IN NS a.root-servers.net.", f"a.root-servers.net. 518400 IN A {ROOT}"]
    for t in tlds():
        lines += [f"{t}. 172800 IN NS ns.nic.{t}.", f"ns.nic.{t}. 172800 IN A 192.0.2.53"]
    zone = dns.zone.from_text("\n".join(lines), origin=".", relativize=False)
    key = ec.generate_private_key(ec.SECP256R1())
    dnskey = dns.dnssec.make_dnskey(key.public_key(), "ECDSAP256SHA256", flags=257)
    with zone.writer() as txn:
        dns.dnssec.sign_zone(zone, txn, keys=[(key, dnskey)], add_dnskey=True, dnskey_ttl=172800, lifetime=86400 * 7)
    return zone.to_text(relativize=False), f". IN DNSKEY {dnskey.to_text()}"


def arithmetic(names):
    """The same count without a network: a "no" covers the gap it falls in."""
    order = sorted(tlds())
    known, asked, at = set(), 0, {}
    for i, p in enumerate(names, 1):
        gap = bisect.bisect(order, p)
        if gap not in known:
            known.add(gap)
            asked += 1
        if i in AT:
            at[i] = asked
    return at


def run(aggressive, anchor, names, port):
    d = f"{RUN}/unbound{port}"
    os.makedirs(d)
    with open(f"{d}/hints", "w") as f:
        f.write(f". 518400 NS a.root-servers.net.\na.root-servers.net. 518400 A {ROOT}\n")
    with open(f"{d}/conf", "w") as f:
        f.write(f"""server:
  interface: 127.0.0.1@{port}
  do-ip6: no
  use-syslog: no
  logfile: "{d}/log"
  username: ""
  chroot: ""
  directory: "{d}"
  pidfile: "{d}/pid"
  module-config: "validator iterator"
  root-hints: "{d}/hints"
  trust-anchor: "{anchor}"
  aggressive-nsec: {"yes" if aggressive else "no"}
remote-control:
  control-enable: no
""")
    watch = listen(f"dst port 53 and dst host {ROOT}", f"{d}/heard")
    p = subprocess.Popen([UNBOUND, "-d", "-c", f"{d}/conf"])
    time.sleep(1.5)
    for n in names:
        r = dns.query.udp(dns.message.make_query(f"{n}.", "A", want_dnssec=True), "127.0.0.1", port=port, timeout=5)
        assert r.rcode() == dns.rcode.NXDOMAIN and r.flags & dns.flags.AD, n
    time.sleep(1)
    watch.terminate()
    watch.wait()
    p.terminate()
    index = {n: i for i, n in enumerate(names, 1)}
    asked, besides = set(), 0
    for line in open(f"{d}/heard"):
        m = re.search(r"\.53: \d+\S* (?:\[.*?\] )?(\S+)\? (\S+)", line)
        if not m:
            continue
        n = m[2].rstrip(".").lower()
        if n in index:
            asked.add(index[n])
        else:
            besides += 1
    return {"asked after": {n: sum(i <= n for i in asked) for n in AT if n <= len(names)}, "besides": besides}


def inside(n):
    sh("ip", "link", "set", "lo", "up")
    sh("ip", "addr", "add", f"{ROOT}/32", "dev", "lo")
    text, anchor = signed_root()
    os.makedirs(f"{RUN}/nsd")
    d = f"{RUN}/nsd"
    with open(f"{d}/root.zone", "w") as f:
        f.write(text)
    with open(f"{d}/conf", "w") as f:
        f.write(f"""server:
  ip-address: {ROOT}
  server-count: 1
  rrl-ratelimit: 0
  username: ""
  chroot: ""
  zonesdir: "{d}"
  pidfile: "{d}/pid"
  xfrdfile: "{d}/xfrd"
  zonelistfile: "{d}/list"
  xfrdir: "{d}"
  database: ""
  logfile: "{d}/log"
remote-control:
  control-enable: no
zone:
  name: "."
  zonefile: "root.zone"
""")
    server = subprocess.Popen([NSD, "-d", "-c", f"{d}/conf"])
    time.sleep(2)
    names = probes(n)
    out = {"top-level domains": len(tlds()), "names": n, "for its own name only": run(False, anchor, names, 5301),
           "for the whole gap": run(True, anchor, names, 5302), "gaps counted without a network": arithmetic(names)}
    server.terminate()
    with open(f"{HERE}/gaps.json", "w") as f:
        json.dump(out, f, indent=1)
        f.write("\n")


def main():
    n = next((int(a) for a in sys.argv[1:] if a.isdigit()), 3000)
    if "inside" in sys.argv:
        return inside(n)
    shutil.rmtree(RUN, ignore_errors=True)
    os.makedirs(RUN)
    sh("ip", "netns", "add", NS)
    try:
        sh("ip", "netns", "exec", NS, sys.executable, os.path.abspath(__file__), "inside", str(n))
    finally:
        sh("ip", "netns", "del", NS)
        shutil.rmtree(RUN, ignore_errors=True)


if __name__ == "__main__":
    main()
