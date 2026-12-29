"""Runs server.c in its four combinations and records who hangs.

Run as root (it uses a network namespace of its own): python3 test_server.py
Writes server.json.
"""
import json, os, socket, subprocess, sys, time

NS = "tcp-receive-and-wakeups"
here = os.path.dirname(os.path.abspath(__file__))


def inside():
    out = {}
    for version in ("once", "drain"):
        for mode in ("edge", "level"):
            p = subprocess.Popen(["/tmp/trw/server", version, mode])
            time.sleep(0.2)
            c = socket.create_connection(("127.0.0.1", 7000))
            c.settimeout(1)
            c.sendall(b"x" * 3000)
            try:
                answer = c.recv(10).decode()
            except TimeoutError:
                answer = None
            ss = subprocess.run(["ss", "-tnH", "state", "established"], capture_output=True, text=True).stdout
            unread = max(int(line.split()[0]) for line in ss.splitlines())
            # then close, and see whether the server closes its side too, and
            # how much processor time it burns in the next half second
            c.close()
            time.sleep(0.2)
            tick = lambda: sum(int(x) for x in open(f"/proc/{p.pid}/stat").read().split()[13:15])
            t = tick()
            time.sleep(0.5)
            busy = (tick() - t) / 50
            left = subprocess.run(["ss", "-tnH", "state", "close-wait"], capture_output=True, text=True).stdout
            out[f"{version} {mode}"] = {"answer": answer, "unread": unread, "ss": ss, "close_wait": bool(left.strip()), "cpu_after_close": busy}
            p.kill()
            p.wait()
    want = {
        "once edge": (None, 2000, True, 0),
        "once level": ("ok", 0, True, 1),
        "drain edge": ("ok", 0, False, 0),
        "drain level": ("ok", 0, False, 0),
    }
    for k, (answer, unread, cw, busy) in want.items():
        r = out[k]
        assert (r["answer"], r["unread"], r["close_wait"], round(r["cpu_after_close"])) == (answer, unread, cw, busy), (k, r)
    json.dump(out, open(os.path.join(here, "server.json"), "w"), indent=1)
    print("ok")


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
