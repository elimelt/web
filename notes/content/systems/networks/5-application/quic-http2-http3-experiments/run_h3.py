"""One lost packet under HTTP/2 over TCP and HTTP/3 over QUIC, in the same runs.

The setup of run.py (two network namespaces joined by linkem, one targeted drop)
with an HTTP/3 server and client beside Node's HTTP/2 ones. Needs root, Node 22+,
a compiled linkem, openssl and aioquic (pip install aioquic==1.10.0):

    LINKEM=./linkem python3 run_h3.py --reps 10 --out raw/h3-a.jsonl
    python3 analyze_h3.py raw/h3-a.jsonl > h3-summary.json

Every repetition runs each mode without and with the loss. Modes: h2 and h3 send
the responses one at a time, h2i and h3i interleave them.
"""

import argparse
import json
import os
import platform
import queue
import subprocess
import sys
import tempfile
import threading
import time

from run import HERE, LINKEM, SRV_IP, expect, in_ns, lines, read_sysctl, sysctl


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rtt", type=float, default=50)
    ap.add_argument("--rate", type=float, default=20)
    ap.add_argument("--reps", type=int, default=10)
    ap.add_argument("--drop-nth", type=int, default=200)
    ap.add_argument("--modes", nargs="+", default=["h2", "h3", "h2i", "h3i"])
    ap.add_argument("--rmem-max", type=int, default=262144)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    tmp = tempfile.mkdtemp()
    cert, key = f"{tmp}/c.pem", f"{tmp}/k.pem"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
                    "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=test"], check=True, capture_output=True)
    holders = [subprocess.Popen(["unshare", "--net", "sleep", "infinity"]) for _ in range(2)]
    cli, srv = holders[0].pid, holders[1].pid
    time.sleep(0.2)
    procs = []
    peer = [sys.executable, os.path.join(HERE, "h3_peer.py")]
    try:
        for pid in (cli, srv):
            sysctl(pid, "net.ipv4.tcp_congestion_control", "reno")
            sysctl(pid, "net.ipv4.tcp_no_metrics_save", "1")
        sysctl(cli, "net.ipv4.tcp_rmem", f"4096 131072 {a.rmem_max}")
        link = subprocess.Popen([LINKEM, "--ns-a", f"/proc/{cli}/ns/net", "--ns-b", f"/proc/{srv}/ns/net",
                                 "--delay-ms", str(a.rtt / 2), "--rate-mbit", str(a.rate), "--queue-kb", "2048",
                                 "--pcap", os.path.splitext(a.out)[0] + ".pcap"],
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        procs.append(link)
        q = queue.Queue()
        threading.Thread(target=lines, args=(link.stdout, q), daemon=True).start()
        expect(q, "ready")
        s2 = subprocess.Popen(in_ns(srv, ["node", f"{HERE}/server.mjs", "--host", SRV_IP, "--h1", "8080", "--h2", "8081",
                                          "--objects", "6", "--size", "131072"]), stdout=subprocess.PIPE, text=True)
        s3 = subprocess.Popen(in_ns(srv, peer + ["server", "--cert", cert, "--key", key]), stdout=subprocess.PIPE, text=True)
        procs += [s2, s3]
        node, aio = json.loads(s2.stdout.readline())["node"], json.loads(s3.stdout.readline())["aioquic"]
        env = {"kernel": platform.release(), "node": node, "aioquic": aio, "python": platform.python_version(),
               "cpu": next(l.split(":", 1)[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name")),
               "cc": read_sysctl(srv, "net.ipv4.tcp_congestion_control"), "args": vars(a),
               "date": time.strftime("%Y-%m-%d")}

        def client(mode):
            cmd = peer + ["client", "--mode", mode] if mode[1] == "3" else ["node", f"{HERE}/client.mjs", "--host", SRV_IP, "--mode", mode]
            return json.loads(subprocess.run(in_ns(cli, cmd), check=True, capture_output=True, text=True, timeout=60).stdout)

        with open(a.out, "w") as f:
            f.write(json.dumps({"environment": env}) + "\n")
            client("h2i"), client("h3i")
            for rep in range(a.reps):
                for mode in a.modes:
                    for lossy in (False, True):
                        link.stdin.write(f"arm {a.drop_nth}\n" if lossy else "disarm\n")
                        link.stdin.flush()
                        expect(q, "armed")
                        r = client(mode)
                        time.sleep(0.2)
                        msgs = []
                        while not q.empty():
                            msgs.append(json.loads(q.get()))
                        r.update(rep=rep, lossy=lossy, drops=[m for m in msgs if "drop" in m], qdrops=[m for m in msgs if "qdrop" in m])
                        f.write(json.dumps(r) + "\n")
                        print(rep, mode, lossy, [round(x["end"]) for x in r["recs"]], len(r["drops"]), len(r["qdrops"]), file=sys.stderr, flush=True)
    finally:
        for p in procs + holders:
            p.terminate()
            p.wait()


if __name__ == "__main__":
    main()
