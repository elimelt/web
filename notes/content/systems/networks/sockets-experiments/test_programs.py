"""Compiles and runs the page's programs against each other.

    unshare -n python3 test_programs.py
"""
import os
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time

from nsutil import lo_up

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import messages  # noqa: E402

TEXT = "hello\nworld\nna\u00efve \u20ac\n".encode() + b"x" * 3000 + b"\nend\n"


def wait_for(path, size):
    for _ in range(400):
        if os.path.getsize(path) >= size:
            return
        time.sleep(0.005)
    raise AssertionError(f"{path}: {os.path.getsize(path)} of {size} bytes")


def start(cmd, out):
    p = subprocess.Popen(cmd, stdout=out, stderr=subprocess.PIPE)
    for _ in range(400):
        with open("/proc/net/tcp") as f:
            if any(":1538 " in r and " 0A " in r for r in f):
                return p
        time.sleep(0.005)
    raise AssertionError(f"{cmd} doesn't listen: {p.stderr.read()}")


def main():
    lo_up()
    with tempfile.TemporaryDirectory() as d:
        for name in ("client", "server"):
            subprocess.run(["gcc", "-Wall", "-Wextra", "-Werror", "-o", f"{d}/{name}", f"{HERE}/{name}.c"], check=True)
        subprocess.run(["gcc", "-std=c11", "-Wall", "-Wextra", "-Werror", "-fsyntax-only", f"{HERE}/prototypes.c"], check=True)
        subprocess.run(["gcc", "-Wall", "-Wextra", "-Werror", "-shared", "-fPIC", "-o", f"{d}/messages.so",
                        f"{HERE}/messages.c"], check=True)
        clients = {"C": [f"{d}/client", "127.0.0.1"], "Python": [sys.executable, f"{HERE}/client.py", "127.0.0.1"]}
        servers = {"C": [f"{d}/server"], "Python": [sys.executable, f"{HERE}/server.py"]}
        for sn, sc in servers.items():
            out = f"{d}/{sn}.out"
            with open(out, "wb") as f:
                p = start(sc, f)
                total = b""
                for cn, cc in clients.items():
                    r = subprocess.run(cc, input=TEXT, check=True, stdout=subprocess.PIPE)
                    assert r.stdout == b"%d bytes read\n" % len(TEXT)
                    total += TEXT
                    wait_for(out, len(total))
                    assert open(out, "rb").read() == total
                    print(cn, "client,", sn, "server: ok")
                # A client that resets the connection doesn't stop the server.
                c = socket.create_connection(("127.0.0.1", 5432))
                c.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, b"\1\0\0\0\0\0\0\0")
                c.close()
                # A second client waits in the queue while the first is served.
                a = socket.create_connection(("127.0.0.1", 5432))
                b = socket.create_connection(("127.0.0.1", 5432))
                b.sendall(b"second\n")
                time.sleep(0.1)
                assert os.path.getsize(out) == len(total)
                a.sendall(b"first\n")
                a.close()
                wait_for(out, len(total) + 13)
                assert open(out, "rb").read() == total + b"first\nsecond\n"
                print(sn, "server: a second client waits for the first")
                # Stop it while a client is connected, and start it again at once.
                p.send_signal(signal.SIGKILL)
                p.wait()
                b.close()
                p = start(sc, f)
                print(sn, "server: restarts beside its old connection")
                p.kill()
                p.wait()

        import ctypes
        lib = ctypes.CDLL(f"{d}/messages.so")
        lib.recv_message.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)]
        length = ctypes.c_size_t()

        def c_recv(s):
            buf = ctypes.create_string_buffer(1 << 20)
            r = lib.recv_message(s.fileno(), buf, len(buf), length)
            assert r >= 0
            return buf.raw[:length.value] if r else None

        bodies = [b"", b"hi", bytes(range(256)) * 1000]
        for name, recv in (("Python", messages.recv_message), ("C", c_recv)):
            a, b = socket.socketpair()
            raw = []
            r, w = socket.socketpair()
            for m in bodies:
                t = threading.Thread(target=messages.send_message, args=(w, m))
                t.start()
                raw.append(messages.recv_exactly(r, 4 + len(m)))
                t.join()

            def drip(data):
                for i in range(0, len(data), 7777):
                    a.sendall(data[i:i + 7777])
            t = threading.Thread(target=drip, args=(b"".join(raw),))
            t.start()
            assert [recv(b) for _ in bodies] == bodies
            t.join()
            a.sendall(b"\0\0\0\5ab")
            a.close()
            if name == "C":
                assert lib.recv_message(b.fileno(), ctypes.create_string_buffer(9), 9, length) == -1
            else:
                try:
                    recv(b)
                    raise AssertionError("an early end passed")
                except EOFError:
                    pass
            # An end between two messages isn't an error, and one inside the length is.
            a, b = socket.socketpair()
            messages.send_message(a, b"last")
            a.close()
            assert recv(b) == b"last" and recv(b) is None
            a, b = socket.socketpair()
            a.sendall(b"\0\0")
            a.close()
            if name == "C":
                assert lib.recv_message(b.fileno(), ctypes.create_string_buffer(9), 9, length) == -1
            else:
                try:
                    recv(b)
                    raise AssertionError("half a length passed")
                except EOFError:
                    pass
            # A length above the limit is refused before anything is read for it.
            a, b = socket.socketpair()
            a.sendall(b"\xff\xff\xff\xff")
            if name == "C":
                assert lib.recv_message(b.fileno(), ctypes.create_string_buffer(9), 9, length) == -1
            else:
                try:
                    recv(b)
                    raise AssertionError("a huge length passed")
                except ValueError:
                    pass
            print(name, "recv_message: ok")


if __name__ == "__main__":
    main()
