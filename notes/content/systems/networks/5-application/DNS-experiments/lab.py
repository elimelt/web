"""The servers behind this note: six NSD processes, each at its own address
inside one network namespace, so that nothing here reaches the real DNS.

  python3 lab.py up            as root
  python3 lab.py up liar       the server of example.org is liar.py instead
  python3 lab.py down
  ip netns exec dnsnote python3 record.py

Needs nsd (4.8.0 used) and iproute2. NSD is found on PATH or in $NSD.
"""
import os
import shutil
import subprocess
import sys
import time

NETNS = "dnsnote"
HERE = os.path.dirname(os.path.abspath(__file__))
RUN = "/tmp/dnsnote"
# server address -> the zones it holds, and nothing else
SERVERS = {
    "198.41.0.4": ["root"],
    "192.0.2.10": ["com"],
    "192.0.2.20": ["net"],
    "192.0.2.30": ["org"],
    "198.51.100.53": ["example.com", "example.net"],
    "198.51.100.77": ["example.org"],
}


def sh(*cmd, **kw):
    return subprocess.run(cmd, check=True, **kw)


def up(liar=False):
    nsd = os.environ.get("NSD") or shutil.which("nsd")
    sh("ip", "netns", "add", NETNS)
    sh("ip", "-n", NETNS, "link", "set", "lo", "up")
    for addr, zones in SERVERS.items():
        sh("ip", "-n", NETNS, "addr", "add", f"{addr}/32", "dev", "lo")
        d = f"{RUN}/{addr}"
        os.makedirs(d, exist_ok=True)
        if liar and zones == ["example.org"]:
            cmd = [sys.executable, f"{HERE}/liar.py", addr, f"{d}/nsd.pid"]
            subprocess.Popen(["ip", "netns", "exec", NETNS, *cmd])
            continue
        conf = [
            "server:", f"  ip-address: {addr}", "  server-count: 1",
            '  username: ""', '  chroot: ""', f'  zonesdir: "{HERE}/zones"',
            f'  pidfile: "{d}/nsd.pid"', f'  xfrdfile: "{d}/xfrd.state"',
            f'  zonelistfile: "{d}/zone.list"', f'  xfrdir: "{d}"',
            '  database: ""', f'  logfile: "{d}/log"', "  minimal-responses: yes",
            "  hide-version: yes", "remote-control:", "  control-enable: no",
        ]
        for z in zones:
            name = "." if z == "root" else z
            conf += ["zone:", f'  name: "{name}"', f'  zonefile: "{z}.zone"']
        with open(f"{d}/nsd.conf", "w") as f:
            f.write("\n".join(conf) + "\n")
        sh("ip", "netns", "exec", NETNS, nsd, "-c", f"{d}/nsd.conf")
    time.sleep(1)


def down():
    for addr in SERVERS:
        try:
            with open(f"{RUN}/{addr}/nsd.pid") as f:
                os.kill(int(f.read()), 15)
        except (OSError, ValueError):
            pass
    time.sleep(0.5)
    subprocess.run(["ip", "netns", "del", NETNS])
    shutil.rmtree(RUN, ignore_errors=True)


if __name__ == "__main__":
    if sys.argv[1] == "up":
        up(liar="liar" in sys.argv)
    else:
        down()
