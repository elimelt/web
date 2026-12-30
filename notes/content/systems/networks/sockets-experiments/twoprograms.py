"""Plays the figure's two programs on Linux, one line at a time.

    node twoprograms_orders.ts MODEL.ts > /tmp/orders.txt
    unshare -n python3 twoprograms.py /tmp/orders.txt > twoprograms.json

Client and server are real processes in a private network namespace. A
letter runs one program's next line (c, s) or kills the process with SIGKILL
(C, S). After each letter the script waits until nothing is in flight, then
writes down what each line returned, the segments on the loopback interface,
and the socket states, unread bytes and accept queue from /proc/net/tcp.
"""

import json
import os
import select
import signal
import socket
import sys
import time

from nsutil import Capture, lo_up, proc_tcp

CLIENT = ["c = socket.socket()", "c.connect(addr)",
          'c.send(b"hello ")', 'c.send(b"world")',
          "c.recv(1024)", "c.close()"]
SERVER = ["l = socket.socket()", "l.bind(addr)", "l.listen()",
          "s, _ = l.accept()", "s.recv(1024)", 's.send(b"hi")',
          "s.close()"]
# x86-64 numbers of accept4 and recvfrom, as /proc/PID/syscall shows them
WAITING = {"288", "45"}
MOVING = {"SYN_SENT", "SYN_RECV", "FIN_WAIT1", "LAST_ACK", "CLOSING"}


class Program:
    def __init__(self, lines, addr):
        go_r, self.go = os.pipe()
        self.out, out_w = os.pipe()
        self.pid = os.fork()
        if self.pid == 0:
            os.close(self.go)
            os.close(self.out)
            self.run(lines, {"socket": socket, "addr": addr}, go_r, out_w)
        os.close(go_r)
        os.close(out_w)
        self.alive = True

    @staticmethod
    def run(lines, names, go, out):
        for line in lines:
            if not os.read(go, 1):
                break
            call = line.split(" = ")[-1]
            try:
                value = eval(call, names)
            except OSError as e:
                os.write(out, type(e).__name__.encode() + b"\n")
                break
            if line.startswith(("c =", "l =")):
                names[line[0]] = value
                value = None
            if line.startswith("s, _"):
                names["s"], value = value[0], "a socket"
            text = "" if value is None else str(value)
            os.write(out, text.replace("'", '"').encode() + b"\n")
        os._exit(0)

    def step(self):
        """Runs the next line until it has returned or is seen waiting."""
        os.write(self.go, b".")
        while not select.select([self.out], [], [], 0.0005)[0]:
            with open(f"/proc/{self.pid}/syscall") as f:
                if f.read().split()[0] in WAITING:
                    return

    def kill(self):
        """SIGKILL, and back when the kernel has closed its descriptors."""
        os.kill(self.pid, signal.SIGKILL)
        os.waitpid(self.pid, 0)
        self.alive = False

    def read(self):
        """Results since last asked; notices the end of the process."""
        got = b""
        while select.select([self.out], [], [], 0)[0]:
            b = os.read(self.out, 4096)
            if not b:
                if self.alive:
                    os.waitpid(self.pid, 0)
                self.alive = False
                break
            got += b
        return got.decode().split("\n")[:-1]


def settle(cap, programs):
    """Waits until nothing has changed for 4 ms and nothing is in flight."""
    segments, results = [], {k: [] for k in programs}
    last, quiet = None, time.monotonic()
    while True:
        new = cap.drain()
        segments += new
        for k, p in programs.items():
            results[k] += p.read()
        rows = sorted(proc_tcp())
        moving = any(r[2] in MOVING or r[3] for r in rows)
        now = time.monotonic()
        if new or moving or rows != last:
            quiet, last = now, rows
        if now - quiet > 0.004:
            return segments, results, rows
        time.sleep(0.0005)


def play(acts, port, cap):
    addr = ("127.0.0.1", port)
    programs = {"client": Program(CLIENT, addr), "server": Program(SERVER, addr)}
    steps = []
    for a in acts:
        p = programs["client" if a in "cC" else "server"]
        p.step() if a in "cs" else p.kill()
        segments, results, rows = settle(cap, programs)
        ends = {"client": "", "server": ""}
        unread, queue = dict(ends), None
        for lport, rport, state, _, rx in rows:
            if port not in (lport, rport):
                continue
            if state == "LISTEN":
                queue = rx
            else:
                who = "server" if lport == port else "client"
                ends[who], unread[who] = state, rx
        wire = [("server" if s["sport"] == port else "client", s["flags"], s["len"])
                for s in segments if port in (s["sport"], s["dport"])]
        steps.append([results["client"], results["server"], wire,
                      [ends["client"], unread["client"] or 0],
                      [ends["server"], unread["server"] or 0], queue])
    for p in programs.values():
        if p.alive:
            p.kill()
        os.close(p.go)
        os.close(p.out)
    settle(cap, {})
    return steps


def main():
    lo_up()
    cap = Capture()
    paths = open(sys.argv[1]).read().split()
    runs = {}
    for i, acts in enumerate(paths):
        runs[acts] = play(acts, 20000 + i, cap)
    print('{"kernel":"%s","python":"%s","fields":["client results","server results",'
          '"segments","client socket, unread","server socket, unread","accept queue"],"runs":{'
          % (os.uname().release, sys.version.split()[0]))
    print(",\n".join(f'"{k}":{json.dumps(v, separators=(",", ":"))}' for k, v in runs.items()))
    print("}}")


if __name__ == "__main__":
    main()
