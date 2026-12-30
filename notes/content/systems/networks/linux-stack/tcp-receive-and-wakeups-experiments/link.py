"""How often does the server of the opening hang behind a slower link?

The same 3,000-byte request, 200 times on a connection of its own, over a veth
pair with 1,500-byte packets. The sender's device cuts it into three segments
(or, "whole", hands it over uncut, as loopback does), and tbf sends them at a
given rate. The client is on processor 1, the server on processor 2.
Run as root, on a quiet machine: python3 link.py > raw/link.jsonl
"""
import json, os, socket, subprocess, sys, time

A, B = "tcp-receive-and-wakeups-a", "tcp-receive-and-wakeups-b"
TRIES = 200
here = os.path.dirname(os.path.abspath(__file__))
sh = lambda line: subprocess.run(line.split(), check=True, stdout=subprocess.DEVNULL)


def ask():
    c = socket.create_connection(("10.9.0.2", 7000))
    c.settimeout(0.03)
    time.sleep(0.002)  # the server has gone back to sleep
    c.sendall(b"x" * 3000)
    try:
        return c.recv(10) == b"ok"
    except TimeoutError:
        return False
    finally:
        c.close()


if sys.argv[1:] == ["ask"]:
    os.sched_setaffinity(0, {1})
    print(sum(not ask() for _ in range(TRIES)))
    sys.exit()

for n in (A, B):
    sh(f"ip netns add {n}")
try:
    sh(f"ip -n {A} link add v0 type veth peer name v1 netns {B}")
    for n, d, ip in ((A, "v0", 1), (B, "v1", 2)):
        sh(f"ip -n {n} addr add 10.9.0.{ip}/24 dev {d}")
        sh(f"ip -n {n} link set {d} up")
    time.sleep(0.5)
    settings = ["whole", "10gbit", "1gbit", "100mbit"]
    for r in range(3):
        for rate in settings if r % 2 == 0 else settings[::-1]:
            state = "on" if rate == "whole" else "off"
            sh(f"ip netns exec {A} ethtool -K v0 tso {state} gso {state}")
            subprocess.run(f"tc -n {A} qdisc del dev v0 root".split(), stderr=subprocess.DEVNULL)
            if rate != "whole":
                sh(f"tc -n {A} qdisc add dev v0 root tbf rate {rate} burst 1600 limit 1mb")
            server = subprocess.Popen(["ip", "netns", "exec", B, "taskset", "-c", "2", "/tmp/trw/server", "once", "edge"])
            time.sleep(0.2)
            hung = subprocess.run(["ip", "netns", "exec", A, sys.executable, os.path.abspath(__file__), "ask"], check=True, capture_output=True, text=True).stdout
            server.kill()
            server.wait()
            print(json.dumps({"link": rate, "round": r, "requests": TRIES, "hung": int(hung)}), flush=True)
finally:
    for n in (A, B):
        sh(f"ip netns del {n}")
