"""Runs server.c and records who hangs. Writes server.json.

Run as root (it uses network namespaces of its own): python3 test_server.py
"""
import json, os, re, socket, subprocess, sys, time

NS = "tcp-receive-and-wakeups"
PORT = 7000
here = os.path.dirname(os.path.abspath(__file__))
ss = lambda state: subprocess.run(["ss", "-tn", "state", state], capture_output=True, text=True).stdout


class Server:
    def __init__(self, version, mode):
        self.p = subprocess.Popen(["/tmp/trw/server", version, mode])
        time.sleep(0.2)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.p.kill()
        self.p.wait()

    def ticks(self):
        return sum(int(x) for x in open(f"/proc/{self.p.pid}/stat").read().split()[13:15])

    def sockets(self):
        fds = f"/proc/{self.p.pid}/fd"
        return sum(os.readlink(f"{fds}/{f}").startswith("socket") for f in os.listdir(fds))


def client():
    c = socket.create_connection(("127.0.0.1", PORT))
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    c.settimeout(0.5)
    return c


def reply(c):
    try:
        return c.recv(10).decode()
    except TimeoutError:
        return None


def unread():
    """Recv-Q of the server's side."""
    for line in ss("established").splitlines()[1:]:
        q, _, mine, _ = line.split()[:4]
        if mine.endswith(f":{PORT}"):
            return int(q)


def inside():
    out = {}
    # One request in one piece, and then the client closes.
    for version in ("once", "drain"):
        for mode in ("edge", "level"):
            with Server(version, mode) as s, client() as c:
                c.sendall(b"x" * 3000)
                r = {"answer": reply(c), "unread": unread(), "ss": ss("established")}
                c.close()
                time.sleep(0.2)
                t = s.ticks()
                time.sleep(0.5)
                r["cpu_after_close"] = (s.ticks() - t) / 50
                r["close_wait"] = f":{PORT}" in ss("close-wait")
                out[f"{version} {mode}"] = r

    # The hanging server again. The same request, in one piece on a connection
    # that has been idle, in one piece right after connecting (when the server
    # may still be busy with the new connection), and in pieces 1 ms apart.
    with Server("once", "edge"):
        for name, idle, pieces in (("idle", 0.005, [3000]), ("at once", 0, [3000]), ("pieces", 0.005, [1448, 1448, 104])):
            answers = 0
            for _ in range(200):
                with client() as c:
                    c.settimeout(0.05)
                    time.sleep(idle)
                    for n in pieces:
                        c.sendall(b"x" * n)
                        time.sleep(0.001)
                    answers += reply(c) == "ok"
            out[f"once edge, {name}"] = {"pieces": pieces, "answered": answers, "of": 200}

    # A client that gives up waiting and sends the request again.
    with Server("once", "edge"), client() as c:
        tries = []
        for _ in range(4):
            c.sendall(b"x" * 3000)
            tries.append({"answer": reply(c), "unread": unread()})
        out["once edge, sent again"] = tries

    # The client sends all it has to say, shuts down its side, reads the
    # answer and closes. Who still holds a descriptor?
    for version in ("short", "drain"):
        answers = 0
        with Server(version, "edge") as s:
            before = s.sockets()
            for _ in range(200):
                with client() as c:
                    c.sendall(b"x" * 3000)
                    c.shutdown(socket.SHUT_WR)
                    answers += reply(c) == "ok"
            time.sleep(0.3)
            out[f"{version} edge, shutdown"] = {"clients": 200, "answered": answers, "close_wait": len(re.findall(f":{PORT} ", ss("close-wait"))), "sockets_still_open": s.sockets() - before}

    json.dump(out, open(os.path.join(here, "server.json"), "w"), indent=1)
    print(json.dumps(out, indent=1))
    for k, want in {"once edge": (None, 1000, False, 0), "once level": ("ok", 0, True, 1), "drain edge": ("ok", 0, False, 0), "drain level": ("ok", 0, False, 0)}.items():
        r = out[k]
        assert (r["answer"], r["unread"], r["close_wait"], round(r["cpu_after_close"])) == want, (k, r)
    assert out["once edge, idle"]["answered"] == 0
    assert out["once edge, pieces"]["answered"] == 200
    assert out["drain edge, shutdown"]["sockets_still_open"] == 0
    assert out["short edge, shutdown"]["sockets_still_open"] > 0


if len(sys.argv) > 1:
    inside()
else:
    os.makedirs("/tmp/trw", exist_ok=True)
    subprocess.run(["gcc", "-O2", "-Wall", "-Wno-unused-result", "-o", "/tmp/trw/server", os.path.join(here, "server.c")], check=True)
    subprocess.run(["ip", "netns", "add", NS], check=True)
    try:
        subprocess.run(["ip", "-n", NS, "link", "set", "lo", "up"], check=True)
        subprocess.run(["ip", "netns", "exec", NS, sys.executable, os.path.abspath(__file__), "inside"], check=True)
    finally:
        subprocess.run(["ip", "netns", "del", NS])
