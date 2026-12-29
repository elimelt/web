"""How much of a socket's buffer does a small segment use up?

Sends N segments of S bytes over the loopback device to a socket that nobody
reads, and prints the bytes charged to it (sk_rmem_alloc, from SO_MEMINFO).
"""
import json, socket, struct, time

out = []
for size, count in ((1, 1), (1, 100), (100, 100), (1448, 1), (1448, 100)):
    l = socket.create_server(("127.0.0.1", 0))
    c = socket.create_connection(l.getsockname())
    s, _ = l.accept()
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    for _ in range(count):
        c.send(b"x" * size)
        time.sleep(0.0005)
    mem = struct.unpack("9I", s.getsockopt(socket.SOL_SOCKET, 55, 36))
    out.append({"size": size, "segments": count, "charged": mem[0], "rcvbuf": mem[1]})
print(json.dumps(out))
