"""Records when a Linux sender with a fixed window lets its packets go.

client --veth-- wire.py --veth-- server. The client's route fixes the
congestion window (initcwnd and a locked cwnd), and tcpdump on the client's
device notes every packet that leaves and every acknowledgement that arrives.

  sudo python3 record.py        # writes results.json

Each entry holds the times (ms) at which data packets left the client, the
times and numbers of the acknowledgements, and what follows from them.
"""
import json
import multiprocessing as mp
import os
import platform
import re
import socket
import statistics
import subprocess
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
C, W, S = "ackclock-c", "ackclock-w", "ackclock-s"
WARM_UP = 100  # bytes
MSS = 1448  # 1,500 bytes with IP and TCP headers and the timestamp option
SECONDS = 0.8
REPEATS = 3


def sh(cmd):
    subprocess.run(cmd, shell=True, check=True)


def clean():
    for ns in (C, W, S):
        subprocess.run(["ip", "netns", "del", ns], stderr=subprocess.DEVNULL)


def setup(window, every):
    clean()
    for ns in (C, W, S):
        sh(f"ip netns add {ns}")
    for ns, far, ip in ((C, "west", 1), (S, "east", 2)):
        sh(f"ip -n {ns} link add eth0 address 02:00:00:00:00:0{ip} type veth peer name {far} netns {W}")
        sh(f"ip -n {ns} addr add 10.0.0.{ip}/24 dev eth0")
        sh(f"ip -n {ns} link set eth0 up && ip -n {W} link set {far} up")
        sh(f"ip -n {ns} neigh add 10.0.0.{3 - ip} lladdr 02:00:00:00:00:0{3 - ip} dev eth0")
        # one packet in the capture is one packet on the wire
        sh(f"ip netns exec {ns} ethtool -K eth0 tso off gso off gro off tx off >/dev/null")
        sh(f"ip netns exec {W} ethtool -K {far} gro off tx off >/dev/null")
    sh(f"ip -n {C} route change 10.0.0.0/24 dev eth0 src 10.0.0.1 initcwnd {window} cwnd lock {window}")
    # an acknowledgement for every packet, or Linux's default
    sh(f"ip -n {S} route change 10.0.0.0/24 dev eth0 src 10.0.0.2 initrwnd 200 quickack {int(every)}")


def enter(ns):
    os.setns(os.open(f"/run/netns/{ns}", os.O_RDONLY), os.CLONE_NEWNET)


def server(up):
    enter(S)
    s = socket.create_server(("10.0.0.2", 5000))
    up.set()
    for _ in range(2):
        c, _ = s.accept()
        while c.recv(1 << 20):
            pass
        c.close()


def client(size):
    enter(C)
    # Linux applies a route's locked cwnd only to a destination it has talked
    # to before (tcp_init_metrics), so a short connection goes first.
    for n in (WARM_UP, size):
        c = socket.socket()
        c.setsockopt(socket.IPPROTO_TCP, socket.TCP_CONGESTION, b"reno")
        c.connect(("10.0.0.2", 5000))
        time.sleep(0.05)
        c.sendall(b"x" * n)
        c.shutdown(socket.SHUT_WR)
        c.recv(1)
        c.close()
        time.sleep(0.1)


def run(window, every=True, wire_args=(), rate=10e6, seconds=SECONDS):
    setup(window, every)
    wire = subprocess.Popen(["ip", "netns", "exec", W, "python3", f"{HERE}/wire.py", "west", "east", *map(str, wire_args)], stdout=subprocess.PIPE)
    wire.stdout.readline()
    log = tempfile.TemporaryFile("w+")
    dump = subprocess.Popen(["ip", "netns", "exec", C, "tcpdump", "-i", "eth0", "-n", "-tt", "-s", "100", "--immediate-mode", "tcp port 5000"], stdout=log, stderr=subprocess.PIPE, text=True)
    dump.stderr.readline()
    dump.stderr.readline()
    up = mp.Event()
    srv = mp.Process(target=server, args=(up,))
    srv.start()
    up.wait()
    size = int(min(rate, window * 12000 / 0.012) * seconds / 12000) * MSS
    cli = mp.Process(target=client, args=(size,))
    cli.start()
    cli.join()
    time.sleep(0.1)
    dump.terminate()
    dump.wait()
    log.seek(0)
    text = log.read()
    wire.terminate()
    wire.wait()
    srv.join(1)
    srv.terminate()
    clean()
    left, acks = [], []  # [ms, number of the packet], [ms, packets acknowledged]
    second = text.split("Flags [S],")[-1]
    for line in re.findall(r"^\d.*", second, re.M):
        t = float(line.split()[0]) * 1000
        m = re.search(r"seq (\d+):(\d+)", line)
        if "10.0.0.1." in line.split(">")[0] and m and int(m[2]) > 1:
            left.append([t, (int(m[2]) - 1) / MSS])
        elif "10.0.0.2." in line.split(">")[0] and (m := re.search(r"ack (\d+)", line)):
            acks.append([t, (int(m[1]) - 1) / MSS])
    t0 = left[0][0]
    left = [[round(t - t0, 3), round(n)] for t, n in left]
    acks = [[round(t - t0, 3), n] for t, n in acks if 0 < t - t0]
    assert max(n for _, n in left) == len(left) == size // MSS, "the capture missed a packet"
    assert len({n for _, n in left}) == len(left), "a packet was sent twice"
    return left, acks


def summary(left, acks, window):
    """Medians after the first three windows, over the rest of the transfer."""
    sent = {n: t for t, n in left}
    n = len(left)
    gaps = [left[i][0] - left[i - 1][0] for i in range(3 * window, n)]
    rtts = [t - sent[round(k)] for t, k in acks if 3 * window < k <= n and round(k) in sent and abs(k - round(k)) < 1e-9]
    t = [x for x in acks if x[1] > 3 * window]
    return {
        "packets": n,
        "gap_ms": round(statistics.median(gaps), 3),
        "gap_p5_p95": [round(x, 3) for x in (sorted(gaps)[len(gaps) // 20], sorted(gaps)[-len(gaps) // 20])],
        "rtt_ms": round(statistics.median(rtts), 3),
        "mbit_s": round((t[-1][1] - t[0][1]) * 0.012 / (t[-1][0] - t[0][0]) * 1000, 3),
        "ack_at_once": round(sum(any(0 <= t - s < 0.15 for s, _ in acks) for t, _ in left[window:]) / (n - window), 3),
    }


if __name__ == "__main__":
    out = {"kernel": platform.release(), "windows": {}, "runs": {}}
    try:
        for w in (3, 6, 10, 14, 16, 30):
            runs = [run(w) for _ in range(REPEATS)]
            out["windows"][w] = [summary(*r, w) for r in runs]
            if w == 10:
                out["runs"]["steady"] = {"left": runs[0][0][:60], "acks": runs[0][1][:60]}
        runs = [run(10, every=False) for _ in range(REPEATS)]
        out["default_acks"] = [summary(*r, 10) for r in runs]
        out["runs"]["default_acks"] = {"left": runs[0][0][-120:], "acks": runs[0][1][-60:]}
        hold = ("--hold-at", 0.3, "--hold", 0.006)
        for name, w, args in (("halve", 10, ("--halve-at", 0.3)), ("hold", 10, hold), ("hold_14", 14, hold)):
            out["runs"][name] = []
            for _ in range(REPEATS):
                left, acks = run(w, wire_args=args)
                out["runs"][name].append({"left": [x for x in left if 270 < x[0] < 400], "acks": [x for x in acks if 270 < x[0] < 400]})
    finally:
        clean()
    json.dump(out, open(os.path.join(HERE, "results.json"), "w"), indent=0)
    print(json.dumps({k: out[k] for k in ("windows", "default_acks")}, indent=1))
