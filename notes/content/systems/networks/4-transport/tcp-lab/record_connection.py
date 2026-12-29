"""Records one short TCP connection between two Linux network namespaces.

client --veth-- wire.py --veth-- server, 8 Mbit/s and 20 ms each way. The
client sends --size bytes, waits for "ok" and closes. wire.py loses two
of its segments. tcpdump runs on the client's device, so the capture holds
exactly what the client sent and received. TCP_INFO is read from the client's
socket every 0.2 ms beside it.

  sudo python3 record_connection.py      # writes connection.txt, connection-info.json
"""
import argparse
import json
import multiprocessing as mp
import os
import platform
import socket
import subprocess
import threading
import time

from tcpinfo import tcp_info

HERE = os.path.dirname(os.path.abspath(__file__))
p = argparse.ArgumentParser()
p.add_argument("--size", type=int, default=17000)
p.add_argument("--drop", default="5001,16001")
p.add_argument("--iw", type=int, default=4)
p.add_argument("--cc", default="reno")
p.add_argument("--out", default="connection")
a = p.parse_args()
C, W, S = "tcp-client", "tcp-wire", "tcp-server"


def sh(cmd):
    subprocess.run(cmd, shell=True, check=True)


def clean():
    for ns in (C, W, S):
        subprocess.run(["ip", "netns", "del", ns], stderr=subprocess.DEVNULL)


def setup():
    clean()
    for ns in (C, W, S):
        sh(f"ip netns add {ns}")
    for ns, far, ip in ((C, "west", 1), (S, "east", 2)):
        sh(f"ip -n {ns} link add eth0 address 02:00:00:00:00:0{ip} type veth peer name {far} netns {W}")
        sh(f"ip -n {ns} addr add 10.0.0.{ip}/24 dev eth0")
        sh(f"ip -n {ns} link set eth0 up && ip -n {W} link set {far} up")
        # known addresses, so that no ARP delays the first segment
        sh(f"ip -n {ns} neigh add 10.0.0.{3 - ip} lladdr 02:00:00:00:00:0{3 - ip} dev eth0")
        # one packet in the capture is one packet on the wire
        sh(f"ip netns exec {ns} ethtool -K eth0 tso off gso off gro off tx off >/dev/null")
        sh(f"ip netns exec {W} ethtool -K {far} gro off tx off >/dev/null")
    sh(f"ip -n {C} route change 10.0.0.0/24 dev eth0 src 10.0.0.1 initcwnd {a.iw}")


def enter(ns):
    os.setns(os.open(f"/run/netns/{ns}", os.O_RDONLY), os.CLONE_NEWNET)


def server(up):
    enter(S)
    s = socket.create_server(("10.0.0.2", 5000))
    up.set()
    c, _ = s.accept()
    got = 0
    while got < a.size:
        got += len(c.recv(65536))
    c.sendall(b"ok")
    c.recv(1)  # returns empty once the client has closed
    c.close()


def client(q):
    enter(C)
    c = socket.socket()
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_CONGESTION, a.cc.encode())
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_MAXSEG, 1012)  # 12 of them for the timestamp option
    seen, stop = [], threading.Event()

    def watch():
        last = None
        while not stop.is_set():
            i = tcp_info(c)
            row = {k: i[k] for k in ("state", "ca_state", "rtt", "rttvar", "rto", "snd_cwnd", "snd_ssthresh", "unacked", "sacked", "lost", "retrans", "total_retrans")}
            if row != last:
                seen.append({"t": time.time(), **row})
                last = row
            time.sleep(0.0002)

    c.connect(("10.0.0.2", 5000))
    t = threading.Thread(target=watch)
    t.start()
    c.sendall(b"x" * a.size)
    assert c.recv(16) == b"ok"
    stop.set()
    t.join()
    c.close()
    time.sleep(0.2)
    ss = subprocess.run(["ss", "-tan", "-o", "state", "all", "dport", "=", ":5000"], capture_output=True, text=True).stdout
    q.put((seen, ss))


try:
    setup()
    wire = subprocess.Popen(["ip", "netns", "exec", W, "python3", f"{HERE}/wire.py", "west", "east", "--drop", a.drop], stdout=subprocess.PIPE)
    wire.stdout.readline()
    dump = subprocess.Popen(["ip", "netns", "exec", C, "tcpdump", "-i", "eth0", "-n", "-S", "-tt", "--immediate-mode", "-l", "tcp port 5000"], stdout=open(os.path.join(HERE, a.out + ".txt"), "w"), stderr=subprocess.PIPE)
    dump.stderr.readline()
    dump.stderr.readline()
    up, q = mp.Event(), mp.Queue()
    srv = mp.Process(target=server, args=(up,))
    srv.start()
    up.wait()
    cli = mp.Process(target=client, args=(q,))
    cli.start()
    seen, ss = q.get()
    time.sleep(0.3)
    dump.terminate()
    dump.wait()
    wire.terminate()
    json.dump({"kernel": platform.release(), "args": vars(a), "ss_after_close": ss, "tcp_info": seen}, open(os.path.join(HERE, a.out + "-info.json"), "w"), indent=0)
finally:
    clean()
