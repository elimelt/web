"""Replays log.json through Unbound, once for each of the figure's nine
settings, and counts what reaches the server at the top. Writes replay.json.

One hour of the log passes in ten seconds, so 48 hours take eight minutes; the
nine resolvers run side by side. The server at the top is NSD. It holds one
zone that delegates the twelve domains, as the root servers of 1988 also held
edu and com. How long things are kept is set in that zone: the TTL of the
delegations, and the last number of the SOA record for "no such name".

  python3 replay.py       as root; about nine minutes

Needs nsd, unbound (NSD and UNBOUND name them if they aren't on PATH),
tcpdump, iproute2 and dnspython.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time

import dns.message
import dns.query

HERE = os.path.dirname(os.path.abspath(__file__))
NS = "dnsdev-replay"
RUN = "/tmp/dnsdev-replay"
SPEED = 360  # seconds of the log to a second
KEEP_YES = [0, 60, 2880]
KEEP_NO = [0, 60, 1440]
CHILD = "192.0.2.53"
NSD = os.environ.get("NSD") or shutil.which("nsd")
UNBOUND = os.environ.get("UNBOUND") or shutil.which("unbound")


def sh(*cmd):
    subprocess.run(cmd, check=True)


def listen(what, path):
    """tcpdump into a file: a pipe that nobody reads would fill and stop it."""
    with open(path, "w") as f:
        return subprocess.Popen(["tcpdump", "--immediate-mode", "-i", "lo", "-nl", what], stdout=f, stderr=subprocess.DEVNULL)


def nsd(addr, zones):
    d = f"{RUN}/{addr}"
    os.makedirs(d)
    conf = ["server:", f"  ip-address: {addr}", "  server-count: 1", '  username: ""', '  chroot: ""',
            f'  zonesdir: "{d}"', f'  pidfile: "{d}/pid"', f'  xfrdfile: "{d}/xfrd"', f'  zonelistfile: "{d}/list"',
            f'  xfrdir: "{d}"', '  database: ""', f'  logfile: "{d}/log"', "  minimal-responses: yes",
            "remote-control:", "  control-enable: no"]
    for i, (name, text) in enumerate(zones.items()):
        with open(f"{d}/{i}.zone", "w") as f:
            f.write(text)
        conf += ["zone:", f'  name: "{name}"', f'  zonefile: "{i}.zone"']
    with open(f"{d}/conf", "w") as f:
        f.write("\n".join(conf) + "\n")
    return subprocess.Popen([NSD, "-d", "-c", f"{d}/conf"])


def top_zone(domains, addr, yes, no):
    lines = [f". 86400 IN SOA a.root-servers.net. x. 1 1800 900 604800 {no}",
             ". 518400 IN NS a.root-servers.net.", f"a.root-servers.net. 518400 IN A {addr}"]
    for d in domains:
        lines += [f"{d}. {yes} IN NS ns.{d}.", f"ns.{d}. {yes} IN A {CHILD}"]
    return "\n".join(lines) + "\n"


def child_zone(d):
    return (f"{d}. 0 IN SOA ns.{d}. x. 1 1 1 1 0\n{d}. 0 IN NS ns.{d}.\n"
            f"ns.{d}. 0 IN A {CHILD}\nhost.{d}. 0 IN A 203.0.113.1\n")


def unbound(i, top):
    d = f"{RUN}/unbound{i}"
    os.makedirs(d)
    with open(f"{d}/hints", "w") as f:
        f.write(f". 518400 NS a.root-servers.net.\na.root-servers.net. 518400 A {top}\n")
    with open(f"{d}/conf", "w") as f:
        f.write(f"""server:
  interface: 127.0.0.1@{5300 + i}
  do-ip6: no
  use-syslog: no
  logfile: "{d}/log"
  username: ""
  chroot: ""
  directory: "{d}"
  pidfile: "{d}/pid"
  module-config: "iterator"
  root-hints: "{d}/hints"
  qname-minimisation: no
  cache-max-ttl: 518400
remote-control:
  control-enable: no
""")
    return subprocess.Popen([UNBOUND, "-d", "-c", f"{d}/conf"])


def inside(log):
    domains = [r["name"] for r in log if r["exists"]]
    events = sorted((t, r["name"], r["exists"]) for r in log for t in r["at"])
    settings = [(y, n) for y in KEEP_YES for n in KEEP_NO]
    tops = [f"198.51.100.{i + 1}" for i in range(9)]
    sh("ip", "link", "set", "lo", "up")
    for a in [CHILD, *tops]:
        sh("ip", "addr", "add", f"{a}/32", "dev", "lo")
    procs = [nsd(CHILD, {d: child_zone(d) for d in domains})]
    for a, (y, n) in zip(tops, settings):
        procs.append(nsd(a, {".": top_zone(domains, a, y * 60 // SPEED, n * 60 // SPEED)}))
    time.sleep(1)
    heard = f"{RUN}/heard"
    watch = listen("dst port 53 and dst net 198.51.100.0/24", heard)
    procs += [watch] + [unbound(i, a) for i, a in enumerate(tops)]
    time.sleep(2)
    wrong = []

    def ask(i, name, exists):
        q = dns.message.make_query(f"host.{name}." if exists else f"{name}.", "A")
        r = dns.query.udp(q, "127.0.0.1", port=5300 + i, timeout=8)
        if bool(r.answer) != exists:
            wrong.append((i, name))

    begin = time.monotonic() - events[0][0] * 60 / SPEED + 1
    for t, name, exists in events:
        time.sleep(max(0, begin + t * 60 / SPEED - time.monotonic()))
        for i in range(9):
            threading.Thread(target=ask, args=(i, name, exists)).start()
    time.sleep(3)
    watch.terminate()
    watch.wait()
    seen = {a: {} for a in tops}
    for line in open(heard):
        m = re.search(r"> (\S+)\.53: \d+\S* (?:\[.*?\] )?(\S+)\? (\S+)", line)
        if m:
            key = f"{m[3]} {m[2]}"
            seen[m[1]][key] = seen[m[1]].get(key, 0) + 1
    for p in procs:
        p.terminate()
    names = {f"host.{r['name']}. A" if r["exists"] else f"{r['name']}. A": r["name"] for r in log}
    out = []
    for a, (y, n) in zip(tops, settings):
        own = {k: v for k, v in seen[a].items() if k not in names}
        out.append({"yes": y, "no": n, "asked": {names[k]: v for k, v in seen[a].items() if k in names}, "besides": own})
    if wrong:
        sys.exit(f"wrong answers: {wrong[:5]}")
    with open(f"{HERE}/replay.json", "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(o) for o in out) + "\n]\n")


def main():
    with open(f"{HERE}/log.json") as f:
        log = json.load(f)
    if "inside" in sys.argv:
        return inside(log)
    shutil.rmtree(RUN, ignore_errors=True)
    os.makedirs(RUN)
    sh("ip", "netns", "add", NS)
    try:
        sh("ip", "netns", "exec", NS, sys.executable, os.path.abspath(__file__), "inside")
    finally:
        sh("ip", "netns", "del", NS)
        shutil.rmtree(RUN, ignore_errors=True)


if __name__ == "__main__":
    main()
