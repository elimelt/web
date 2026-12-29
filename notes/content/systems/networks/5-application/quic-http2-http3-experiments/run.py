"""Head-of-line blocking under one lost packet: HTTP/2 over one TCP connection
against HTTP/1.1 over one TCP connection per object.

Two network namespaces (client, server) are joined by TUN devices, and
linkem.c moves packets between them at a fixed rate with a fixed one-way
delay of RTT/2 (the test kernel has no sch_netem). Before each lossy run
linkem is armed (a line on its stdin) to drop the Nth server-to-client data
packet, N chosen per mode so that the loss falls at a similar time after the
requests; before each clean run it is disarmed. The server is Node's own http/http2
modules (server.mjs); the client is client.mjs, which records when each chunk
of each object reaches the application. Needs root, Node 22+ and a compiled
linkem; no Python packages:

    cc -O2 -Wall -o linkem linkem.c
    flock /tmp/locks/bench.lock taskset -c 2,3 python3 run.py --rtt 50 --reps 20 --rmem-max 262144 --out raw/rtt50.jsonl
    (likewise --rtt 20 and --rtt 100 with --reps 10), then python3 analyze.py raw/rttX.jsonl > raw/rttX.analysis.json
    for each and python3 summarize.py raw/rtt{20,50,100}.analysis.json > summary.json

summary-default-buffer.json is the same at --rtt 50 --reps 10 --modes h2 h2i without --rmem-max.

Clean and lossy runs of both modes are interleaved within each repetition.
Both namespaces use Reno (a network namespace may select only an algorithm in
the host's tcp_allowed_congestion_control, here "reno bbr") and
tcp_no_metrics_save=1, so no run inherits cached path metrics.
"""

import argparse
import json
import os
import platform
import queue
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
LINKEM = os.environ.get("LINKEM", os.path.join(HERE, "linkem"))
SRV_IP = "10.30.0.2"


def in_ns(pid, cmd):
    return ["nsenter", f"--net=/proc/{pid}/ns/net"] + cmd


def sysctl(pid, key, value):
    subprocess.run(in_ns(pid, ["sh", "-c", f"echo '{value}' > /proc/sys/{key.replace('.', '/')}"]), check=True)


def read_sysctl(pid, key):
    return subprocess.run(in_ns(pid, ["cat", f"/proc/sys/{key.replace('.', '/')}"]),
                          capture_output=True, text=True).stdout.strip()


def lines(stream, q):
    for line in stream:
        q.put(line)


def expect(q, key, timeout=5):
    deadline = time.time() + timeout
    while True:
        msg = json.loads(q.get(timeout=max(0.01, deadline - time.time())))
        if key in msg:
            return msg


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rtt", type=float, default=50)
    ap.add_argument("--rate", type=float, default=20)
    ap.add_argument("--queue-kb", type=float, default=2048)
    ap.add_argument("--objects", type=int, default=6)
    ap.add_argument("--size", type=int, default=131072)
    ap.add_argument("--drop-nth", type=int, default=200, help="data packet lost in HTTP/2 runs")
    ap.add_argument("--drop-nth-h1", type=int, default=500,
                    help="data packet lost in HTTP/1.1 runs, whose six connections ramp up faster")
    ap.add_argument("--reps", type=int, default=10)
    ap.add_argument("--modes", nargs="+", default=["h2", "h2i", "h1"])
    ap.add_argument("--rmem-max", type=int, default=0,
                    help="if set, the client's tcp_rmem maximum, which caps each connection's receive window")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)

    holders = [subprocess.Popen(["unshare", "--net", "sleep", "infinity"]) for _ in range(2)]
    cli, srv_ns = holders[0].pid, holders[1].pid
    time.sleep(0.2)
    link = srv = None
    try:
        for pid in (cli, srv_ns):
            sysctl(pid, "net.ipv4.tcp_congestion_control", "reno")
            sysctl(pid, "net.ipv4.tcp_no_metrics_save", "1")
        if a.rmem_max:
            sysctl(cli, "net.ipv4.tcp_rmem", f"4096 131072 {a.rmem_max}")
        link = subprocess.Popen([LINKEM, "--ns-a", f"/proc/{cli}/ns/net", "--ns-b", f"/proc/{srv_ns}/ns/net",
                                 "--delay-ms", str(a.rtt / 2), "--rate-mbit", str(a.rate),
                                 "--queue-kb", str(a.queue_kb),
                                 "--pcap", os.path.splitext(a.out)[0] + ".pcap"],
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        q = queue.Queue()
        threading.Thread(target=lines, args=(link.stdout, q), daemon=True).start()
        expect(q, "ready")
        srv = subprocess.Popen(in_ns(srv_ns, ["node", os.path.join(HERE, "server.mjs"), "--host", SRV_IP,
                                              "--h1", "8080", "--h2", "8081", "--objects", str(a.objects),
                                              "--size", str(a.size)]), stdout=subprocess.PIPE, text=True)
        hello = json.loads(srv.stdout.readline())
        assert hello["ready"]
        env = {"kernel": platform.release(),
               "cpu": next((l.split(":", 1)[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name")), None),
               "node": hello["node"], "python": platform.python_version(),
               "cc": read_sysctl(srv_ns, "net.ipv4.tcp_congestion_control"),
               "tcp_recovery": read_sysctl(srv_ns, "net.ipv4.tcp_recovery"),
               "tcp_sack": read_sysctl(srv_ns, "net.ipv4.tcp_sack"),
               "tcp_no_metrics_save": read_sysctl(srv_ns, "net.ipv4.tcp_no_metrics_save"),
               "client_tcp_rmem": read_sysctl(cli, "net.ipv4.tcp_rmem"),
               "args": vars(a)}

        def client(mode):
            out = subprocess.run(in_ns(cli, ["node", os.path.join(HERE, "client.mjs"), "--host", SRV_IP,
                                             "--mode", mode, "--objects", str(a.objects), "--size", str(a.size)]),
                                 check=True, capture_output=True, text=True, timeout=60).stdout
            return json.loads(out)

        with open(a.out, "w") as f:
            f.write(json.dumps({"environment": env}) + "\n")
            client("h2")  # warm-up, discarded
            for rep in range(a.reps):
                for mode in a.modes:
                    for lossy in (False, True):
                        nth = a.drop_nth_h1 if mode == "h1" else a.drop_nth
                        link.stdin.write(f"arm {nth}\n" if lossy else "disarm\n")
                        link.stdin.flush()
                        expect(q, "armed")
                        r = client(mode)
                        time.sleep(0.3)
                        drops, qdrops = [], []
                        while not q.empty():
                            m = json.loads(q.get())
                            if "drop" in m:
                                drops.append(m)
                            if "qdrop" in m:
                                qdrops.append(m["qdrop"])
                        r.update(rep=rep, lossy=lossy, drop_nth=nth if lossy else None, drops=drops, qdrops=qdrops, rtt_ms=a.rtt, rate_mbit=a.rate)
                        f.write(json.dumps(r) + "\n")
                        f.flush()
                        print(f"rep {rep} {mode} lossy={lossy}: ends "
                              f"{[round(x['end']) for x in r['recs']]} drops {len(drops)} qdrops {len(qdrops)}", file=sys.stderr, flush=True)
                        time.sleep(0.3)
            srv.terminate()
            srv.wait()
            srv = None
            link.stdin.close()
            link.terminate()
            _, err = link.communicate()
            link = None
            f.write(json.dumps({"linkem": err.strip().splitlines()[-1]}) + "\n")
            print(err.strip().splitlines()[-1], file=sys.stderr)
    finally:
        for p in (srv, link):
            if p:
                p.terminate()
        for h in holders:
            h.terminate()
            h.wait()


if __name__ == "__main__":
    main()
