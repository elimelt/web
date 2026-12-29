"""Linux TCP with a receiver that reads on a schedule, over a slow round trip.

The page's figure is a model of this connection; its tests replay these runs.
Two network namespaces are joined by linkem (10 Mbit/s, 600 ms round trip).
The receiver asks for SO_RCVBUF 16 KiB and calls recv() only at the listed
times. tcpdump runs at both ends. Needs root, iproute2, tcpdump and linkem:

    cc -O2 -Wall -o linkem linkem.c
    sudo python3 slow_reader.py [run ...]   # adds to results_reader.json
"""

import json
import os
import subprocess
import sys
import time

import run_experiments as lab

lab.SND, lab.RCV, lab.RATE_MBIT = "fr_snd", "fr_rcv", 10
HERE = os.path.dirname(os.path.abspath(__file__))
RTT_MS = 600
ALL = 65536

# name: (seconds to run, openings to lose, [(second, bytes to recv), ...])
RUNS = {
    "asleep": (32, 0, []),
    "read-all": (16, 0, [(9, ALL)]),
    "update-lost": (22, 1, [(9, ALL)]),
    "sips": (22, 0, [(9 + 0.3 * i, 200) for i in range(30)]),
    "busy": (16, 0, [(6 + 0.05 * i, ALL) for i in range(120)]),
}

RECEIVER = r"""
import fcntl, json, socket, struct, sys, termios, time
schedule, rcvbuf, port = json.loads(sys.argv[1]), int(sys.argv[2]), 5001
srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, rcvbuf)
srv.bind(("0.0.0.0", port)); srv.listen(1)
print("ready", flush=True)
conn, _ = srv.accept()
start, log = time.time(), []
def held():
    return struct.unpack("i", fcntl.ioctl(conn, termios.FIONREAD, b"\0" * 4))[0]
for at, n in schedule:
    time.sleep(max(0, start + at - time.time()))
    before = held()
    t = time.time()
    got = len(conn.recv(n)) if before else 0
    log.append({"t": t, "asked": n, "held": before, "got": got})
print(json.dumps({"start": start, "calls": log}), flush=True)
sys.stdin.read()
"""

SENDER = r"""
import socket, struct, sys, time
s = socket.socket()
# BBR would pace the segments out. CUBIC sends what the window allows at once.
s.setsockopt(socket.IPPROTO_TCP, socket.TCP_CONGESTION, b"cubic")
# Reset at the end, or the orphaned socket would go on probing during the next run.
s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
s.connect(("10.9.0.2", 5001))
s.settimeout(float(sys.argv[1]))
end = time.time() + float(sys.argv[1])
try:
    while time.time() < end:
        s.send(b"\0" * 65536)
except TimeoutError:
    pass
"""


def one(seconds, lose, schedule):
    link = lab.Link(RTT_MS / 2)
    link.cmd += ["--lose-opening", str(lose)]
    caps = {"sender": (lab.SND, "tun0"), "receiver": (lab.RCV, "tun1")}
    with link:
        dumps = []
        for name, (ns, dev) in caps.items():
            dumps.append(subprocess.Popen(
                ["ip", "netns", "exec", ns, "tcpdump", "-i", dev, "-n", "-s", "96", "-U",
                 "-w", f"/tmp/fr_{name}.pcap", "tcp port 5001"], stderr=subprocess.DEVNULL))
        time.sleep(1)
        rcv = subprocess.Popen(
            ["ip", "netns", "exec", lab.RCV, "python3", "-I", "-c", RECEIVER, json.dumps(schedule), "16384"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        rcv.stdout.readline()
        subprocess.run(["ip", "netns", "exec", lab.SND, "python3", "-I", "-c", SENDER, str(seconds)], check=True)
        for d in dumps:
            d.terminate(), d.wait()
        reader = json.loads(rcv.stdout.readline())
        rcv.stdin.close(), rcv.kill(), rcv.wait()
    zero = reader["start"]
    packets = {}
    for name in caps:
        text = subprocess.run(["tcpdump", "-r", f"/tmp/fr_{name}.pcap", "-n", "-tt", "-S", "-v"],
                              capture_output=True, text=True).stdout
        os.remove(f"/tmp/fr_{name}.pcap")
        rows = lab.parse_tcpdump(text)
        base = next(p["seq"] for p in rows if p["dir"] == "data" and "S" in p["flags"]) + 1
        packets[name] = [
            {"t": round(p["t"] - zero, 4), "from": "sender" if p["dir"] == "data" else "receiver",
             **({"seq": p["seq"] - base if p["seq"] else None, "len": p["len"]} if p["dir"] == "data"
                else {"ack": p["ack"] - base, "window": p["win_raw"]})}
            for p in rows if not set("SR") & set(p["flags"])]
    calls = [{**c, "t": round(c["t"] - zero, 4)} for c in reader["calls"]]
    return {"seconds": seconds, "lose_opening": lose, "calls": calls, "packets": packets}


def main():
    lab.setup()
    for ns in (lab.SND, lab.RCV):
        # An idle sender would otherwise restart from a small congestion window.
        lab.sh(f"ip netns exec {ns} sysctl -qw net.ipv4.tcp_slow_start_after_idle=0")
    names = sys.argv[1:] or RUNS
    path = os.path.join(HERE, "results_reader.json")
    out = json.load(open(path)) if os.path.exists(path) else {"runs": {}}
    out["environment"] = {**lab.environment(), "rtt_ms": RTT_MS, "rcvbuf_request": 16384,
                          "tcp_slow_start_after_idle": 0, "congestion_control": "cubic"}
    for name in names:
        out["runs"][name] = one(*RUNS[name])
        print(name, len(out["runs"][name]["packets"]["sender"]), "packets", flush=True)
    for ns in (lab.SND, lab.RCV):
        lab.sh(f"ip netns del {ns}")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
