"""Page load time over an emulated path, for HTTP/1.0, HTTP/1.1 and HTTP/2.

Two network namespaces (client, server) are joined by TUN devices, and
linkem.c moves packets between them at a fixed rate with a fixed one-way
delay of RTT/2 (the test kernel has no sch_netem). The server is Node's own
http/http2 modules (server.mjs); the client is client.py (asyncio + h2) and,
for a cross-check, curl. Needs root, Node 22+, a compiled linkem and a Python
with pyroute2 and h2:

    cc -O2 -Wall -o linkem linkem.c
    python3 -m venv venv && venv/bin/pip install pyroute2==0.9.7 h2==4.4.1
    flock /tmp/locks/bench.lock taskset -c 2,3 venv/bin/python run.py --rtt 100 --out raw/rtt100.jsonl
    (likewise --rtt 50, and --rtt 10 --queue-kb 2048), then gzip raw/*.jsonl and run python3 summarize.py raw/*.jsonl.gz

Each (RTT, rate) path gets a fresh linkem and server; the five client modes
are interleaved within each repetition. Both namespaces use Reno (a network
namespace may only select an algorithm in the host's
tcp_allowed_congestion_control, which here is "reno bbr") and
tcp_no_metrics_save=1, so no page load inherits cached path metrics from the
one before.
"""

import argparse
import json
import os
import platform
import statistics
import subprocess
import sys
import time

from pyroute2 import IPRoute, NetNS, netns

HERE = os.path.dirname(os.path.abspath(__file__))
LINKEM = os.environ.get("LINKEM", os.path.join(HERE, "linkem"))
PY = sys.executable
CLI, SRV = "r7http_cli", "r7http_srv"
CLI_IP, SRV_IP = "10.20.0.1", "10.20.0.2"
MODES = [("h10", 1), ("h10", 6), ("h11", 1), ("h11", 6), ("h2", 1)]
OBJECTS, SIZE = 30, 20480


def in_ns(ns, cmd, **kw):
    return ["nsenter", f"--net=/var/run/netns/{ns}"] + cmd


def sysctl(ns, key, value):
    subprocess.run(in_ns(ns, ["sh", "-c", f"echo '{value}' > /proc/sys/{key.replace('.', '/')}"]), check=True)


def read_sysctl(ns, key):
    return subprocess.run(in_ns(ns, ["cat", f"/proc/sys/{key.replace('.', '/')}"]),
                          capture_output=True, text=True).stdout.strip()


def make_namespaces():
    for ns in (CLI, SRV):
        if ns in netns.listnetns():
            netns.remove(ns)
        netns.create(ns)
        with NetNS(ns) as ipr:
            ipr.link("set", index=ipr.link_lookup(ifname="lo")[0], state="up")
        sysctl(ns, "net.ipv4.tcp_congestion_control", "reno")
        sysctl(ns, "net.ipv4.tcp_no_metrics_save", "1")


def remove_namespaces():
    for ns in (CLI, SRV):
        if ns in netns.listnetns():
            netns.remove(ns)


def configure_tun(ns, dev, addr):
    with NetNS(ns) as ipr:
        for _ in range(50):
            idx = ipr.link_lookup(ifname=dev)
            if idx:
                break
            time.sleep(0.02)
        idx = idx[0]
        ipr.link("set", index=idx, mtu=1500, txqlen=20000, state="up")
        ipr.addr("add", index=idx, address=addr, prefixlen=24)


def start_path(rtt_ms, rate_mbit, queue_kb=None):
    bdp = rate_mbit * 1e6 / 8 * rtt_ms / 1e3
    if queue_kb is None:  # two BDP, at least 200 packets
        queue_kb = max(2 * bdp, 200 * 1500) / 1024
    link = subprocess.Popen([LINKEM, "--ns-a", CLI, "--ns-b", SRV, "--delay-ms", str(rtt_ms / 2),
                             "--rate-mbit", str(rate_mbit), "--queue-kb", f"{queue_kb:.0f}"],
                            stderr=subprocess.PIPE, text=True)
    configure_tun(CLI, "tun0", CLI_IP)
    configure_tun(SRV, "tun1", SRV_IP)
    srv = subprocess.Popen(in_ns(SRV, ["node", os.path.join(HERE, "server.mjs"), "--host", SRV_IP,
                                       "--h1", "8080", "--h2", "8081", "--objects", str(OBJECTS),
                                       "--size", str(SIZE)]), stdout=subprocess.PIPE, text=True)
    hello = json.loads(srv.stdout.readline())
    assert hello["ready"]
    return link, srv, hello, round(queue_kb)


def stop_path(link, srv):
    srv.terminate()
    srv.wait()
    link.terminate()
    _, err = link.communicate()
    return err.strip().splitlines()[-1]


def client(mode, k, reps=1, extra=()):
    out = subprocess.run(in_ns(CLI, [PY, "-I", os.path.join(HERE, "client.py"), "--host", SRV_IP,
                                     "--mode", mode, "--k", str(k), "--objects", str(OBJECTS),
                                     "--size", str(SIZE), "--reps", str(reps), *extra]),
                         check=True, capture_output=True, text=True).stdout
    return [json.loads(l) for l in out.splitlines()]


def curl_objects(mode, k):
    """Wall time of one curl process fetching the 30 objects (no HTML), in ms."""
    urls = []
    port = 8081 if mode == "h2" else 8080
    for i in range(OBJECTS):
        urls += [f"http://{SRV_IP}:{port}/obj/{i}", "-o", "/dev/null"]
    flag = {"h10": "--http1.0", "h11": "--http1.1", "h2": "--http2-prior-knowledge"}[mode]
    par = ["--parallel", "--parallel-max", str(k if mode != "h2" else 100)] if (k > 1 or mode == "h2") else []
    t = time.perf_counter()
    subprocess.run(in_ns(CLI, ["curl", "-s", "--fail", flag, *par, *urls]), check=True)
    return (time.perf_counter() - t) * 1e3


def curl_startup():
    t = time.perf_counter()
    subprocess.run(in_ns(CLI, ["curl", "-s", "-o", "/dev/null", "file:///dev/null"]), check=True)
    return (time.perf_counter() - t) * 1e3


def environment():
    cpu = next((l.split(":", 1)[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name")), None)
    node = subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip()
    curl = subprocess.run(["curl", "--version"], capture_output=True, text=True).stdout.splitlines()[0]
    import h2
    return {"kernel": platform.release(), "cpu": cpu, "cores": os.cpu_count(), "python": platform.python_version(),
            "h2": h2.__version__, "node": node, "curl": curl,
            "cc": read_sysctl(SRV, "net.ipv4.tcp_congestion_control"),
            "initcwnd_note": "Linux default TCP_INIT_CWND 10",
            "tcp_slow_start_after_idle": read_sysctl(SRV, "net.ipv4.tcp_slow_start_after_idle"),
            "tcp_no_metrics_save": read_sysctl(SRV, "net.ipv4.tcp_no_metrics_save"),
            "objects": OBJECTS, "size": SIZE}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rtt", type=float, nargs="+", default=[100, 50, 10])
    ap.add_argument("--rate", type=float, nargs="+", default=[10, 100])
    ap.add_argument("--reps", type=int, default=5)
    ap.add_argument("--curl-reps", type=int, default=3)
    ap.add_argument("--queue-kb", type=float, default=None,
                    help="bottleneck queue; the default (2 BDP, at least 200 packets) dropped packets at 10 ms "
                         "and 10 Mbit/s, so that path was run with --queue-kb 2048")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    try:
        make_namespaces()
        with open(a.out, "w") as f:
            f.write(json.dumps({"environment": environment()}) + "\n")
            for rtt in a.rtt:
                for rate in a.rate:
                    link, srv, hello, qkb = start_path(rtt, rate, a.queue_kb)
                    time.sleep(0.3)
                    client("h11", 1, reps=1)  # warm-up load, discarded
                    for rep in range(a.reps):
                        for mode, k in MODES:
                            for r in client(mode, k):
                                r.update(rtt_ms=rtt, rate_mbit=rate, rep=rep)
                                f.write(json.dumps(r) + "\n")
                            time.sleep(0.3)
                    for rep in range(a.curl_reps):
                        for mode, k in MODES:
                            base = curl_startup()
                            wall = curl_objects(mode, k)
                            time.sleep(0.3)
                            ours = client(mode, k, extra=["--no-html"])[0]["plt_ms"]
                            f.write(json.dumps({"curl": True, "mode": mode, "k": k, "rtt_ms": rtt, "rate_mbit": rate,
                                                "rep": rep, "curl_wall_ms": round(wall, 2),
                                                "curl_startup_ms": round(base, 2), "client_ms": ours}) + "\n")
                            time.sleep(0.3)
                    stats = stop_path(link, srv)
                    f.write(json.dumps({"path": True, "rtt_ms": rtt, "rate_mbit": rate, "queue_kb": qkb,
                                        "node": hello["node"], "linkem": stats}) + "\n")
                    f.flush()
                    print(f"rtt {rtt} rate {rate}: {stats}", file=sys.stderr, flush=True)
    finally:
        remove_namespaces()


if __name__ == "__main__":
    main()
