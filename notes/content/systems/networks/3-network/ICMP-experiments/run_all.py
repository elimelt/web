"""Run every experiment on fresh copies of the topology in topo.py and write
raw/*.json (plus pcaps of the runs the figure replays).

    flock /tmp/locks/bench.lock taskset -c 2,3 \
        unshare -nm --propagation private python3 run_all.py

Needs root, nsenter and iproute2. About six minutes.
"""

import json
import os
import platform
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from topo import H1, H2, Topology, nspath, read_sysctl, sh, sysctl, v4  # noqa: E402

RAW = os.path.join(HERE, "raw")
REPS = 5


def probe(node, *args):
    r = sh(node, "python3 " + os.path.join(HERE, "probes.py") + " " + " ".join(map(str, args)),
           capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr)
    return json.loads(r.stdout)


def snmp(node):
    """The Icmp and IcmpMsg rows of /proc/net/snmp as dicts."""
    lines = sh(node, "cat /proc/net/snmp", capture_output=True, text=True).stdout.splitlines()
    out = {}
    for i in range(0, len(lines) - 1, 2):
        k, v = lines[i].split(), lines[i + 1].split()
        if k[0] in ("Icmp:", "IcmpMsg:"):
            out.update({f"{k[0][:-1]}.{a}": int(b) for a, b in zip(k[1:], v[1:])})
    return out


def fresh(sysctls=None, narrow=1400):
    t = Topology(narrow)
    for (node, key), val in (sysctls or {}).items():
        sysctl(node, key, val)
    return t


def traceroutes():
    out = {}
    for mode in ("udp", "icmp"):
        runs = []
        for rep in range(REPS):
            t = fresh()
            try:
                args = [f"traceroute-{mode}", "--dst", H2, "--iface", "h1r1"]
                if rep == 0:
                    args += ["--pcap", os.path.join(RAW, f"traceroute-{mode}.pcap")]
                runs.append(probe("h1", *args))
            finally:
                t.close()
        out[mode] = runs
    return out


def pmtud():
    runs = []
    for rep in range(REPS):
        t = fresh()
        try:
            args = ["pmtud", "--dst", H2, "--iface", "h1r1"]
            if rep == 0:
                args += ["--pcap", os.path.join(RAW, "pmtud.pcap")]
            o = probe("h1", *args)
            o["route_get"] = t.route_get("h1", H2)
            o["r2_snmp"] = snmp("r2")
            runs.append(o)
        finally:
            t.close()
    return runs


RATE_CASES = [
    # name, r1 icmp_ratelimit (ms), probes, rate (0 = back to back)
    ("burst-default", 1000, 200, 0),
    ("paced-default", 1000, 1000, 100),
    ("paced-100ms", 100, 1000, 100),
    ("burst-off", 0, 200, 0),
    ("paced-off", 0, 4000, 2000),
]


def ratelimit():
    out = {}
    for name, rl, n, rate in RATE_CASES:
        runs = []
        for rep in range(REPS):
            t = fresh({("r1", "net.ipv4.icmp_ratelimit"): rl})
            try:
                o = probe("h1", "burst", "--dst", H2, "--n", n, "--rate", rate, "--ttl", 1)
                o["r1_snmp"] = snmp("r1")
                o["reply_t"] = [round(x, 4) for x in o["reply_t"]]
                runs.append(o)
            finally:
                t.close()
        out[name] = {"ratelimit_ms": rl, "n": n, "rate": rate, "runs": runs}
    return out


def shared():
    """Default limits: 50, 200 and 1000 probes from one address, then one from a second."""
    runs = []
    for n in (50, 200, 1000):
        for rep in range(REPS):
            t = fresh()
            try:
                sh("h1", "ip addr add 10.0.1.2/24 dev h1r1")
                o = probe("h1", "two-sources", "--dst", H2, "--src", H1, "10.0.1.2", "--n", n)
                snmp1 = snmp("r1")
                o["r1"] = {k: snmp1[f"Icmp.{k}"] for k in ("OutTimeExcds", "OutRateLimitHost", "OutRateLimitGlobal")}
                runs.append(o)
            finally:
                t.close()
    return runs


def ping_vs_traceroute():
    """Echo Requests are answered without limit (type 0 is not in
    icmp_ratemask); five traceroutes in a row are not."""
    out = {"ping": [], "repeat": []}
    for rep in range(3):
        t = fresh()
        try:
            o = probe("h1", "ping", "--dst", v4("r1", 1), "--count", 1000, "--interval", 0.001)
            out["ping"].append({"sent": o["sent"], "lost": o["lost"]})
        finally:
            t.close()
    for rep in range(3):
        t = fresh()
        try:
            series = []
            for k in range(5):
                o = probe("h1", "traceroute-udp", "--dst", H2, "--wait", 1.0)
                series.append([[p["addr"] for p in hop] for hop in o["hops"]])
            out["repeat"].append(series)
        finally:
            t.close()
    return out


def tcp():
    """One 4 MB transfer down the note's path A, and two down its path B, whose
    narrow link takes 1240 bytes and whose router 2 sends no ICMP."""
    out = {}
    for mode in ("pmtud", "blackhole-probing0", "blackhole-probing1"):
        runs = []
        for rep in range(REPS):
            t = fresh({("h1", "net.ipv4.tcp_mtu_probing"): 1 if mode.endswith("1") else 0},
                      narrow=1240 if mode.startswith("blackhole") else 1400)
            if mode.startswith("blackhole"):
                t.black_hole_icmp("r2")
            srv = subprocess.Popen(["nsenter", f"--net={nspath('h2')}", "python3",
                                    os.path.join(HERE, "tcpxfer.py"), "server"],
                                   stdout=subprocess.PIPE, text=True)
            try:
                srv.stdout.readline()
                r = sh("h1", f"python3 {os.path.join(HERE, 'tcpxfer.py')} client --dst {H2} --limit 20",
                       capture_output=True, text=True)
                o = json.loads(r.stdout)
                # keep only the samples where the segment size, the path MTU or
                # the number of retransmissions changed, and the last
                keep, prev = [], None
                for s in o["samples"]:
                    if prev is None or s[2:] != prev[2:] or s is o["samples"][-1]:
                        keep.append(s)
                    prev = s
                o["samples"] = keep
                o["r2_snmp"] = snmp("r2")
                runs.append(o)
            finally:
                srv.kill()
                srv.wait()
                t.close()
        out[mode] = runs
    return out


def env():
    t = Topology()
    try:
        keys = ["net.ipv4.icmp_ratelimit", "net.ipv4.icmp_ratemask", "net.ipv4.icmp_msgs_per_sec",
                "net.ipv4.icmp_msgs_burst", "net.ipv4.tcp_mtu_probing", "net.ipv4.tcp_base_mss",
                "net.ipv4.tcp_retries1", "net.ipv4.tcp_retries2", "net.ipv4.route.mtu_expires",
                "net.ipv4.route.min_pmtu", "net.ipv4.ip_no_pmtu_disc"]
        sysctls = {k: read_sysctl("h1", k) for k in keys}
    finally:
        t.close()
    return {"kernel": platform.release(), "python": platform.python_version(),
            "cpu": subprocess.run(["sh", "-c", "grep -m1 'model name' /proc/cpuinfo"], capture_output=True,
                                  text=True).stdout.strip(), "nproc": os.cpu_count(), "sysctls": sysctls,
            "date": time.strftime("%Y-%m-%d")}


if __name__ == "__main__":
    os.makedirs(RAW, exist_ok=True)
    parts = sys.argv[1:] or ["env", "traceroutes", "pmtud", "ratelimit", "shared", "ping_vs_traceroute", "tcp"]
    for name in parts:
        t0 = time.time()
        res = globals()[name]()
        with open(os.path.join(RAW, f"{name}.json"), "w") as f:
            json.dump(res, f)
        print(name, f"{time.time() - t0:.1f} s", flush=True)
