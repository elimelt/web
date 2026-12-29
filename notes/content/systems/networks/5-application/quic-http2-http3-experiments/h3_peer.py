"""HTTP/3 server and client for the loss experiment, on aioquic.

    python3 h3_peer.py server --host 10.30.0.2 --port 8443 --cert c.pem --key k.pem
    python3 h3_peer.py client --host 10.30.0.2 --port 8443 --mode h3i

The server answers GET /obj/<i> with `size` random bytes. aioquic takes turns
between the streams that have data, one packet each, which is mode h3i. In mode
h3 (requests without "priority: u=3, i") the server hands a response to aioquic
only when every byte of the one before has been sent once.

The client prints one JSON line in the format of client.mjs, plus "packets": for
every UDP datagram from the server, in order of arrival, the QUIC packet numbers
and the STREAM frames [stream, offset, length] in it. The time a datagram
reached the host comes from linkem's capture (see analyze_h3.py).
"""

import argparse
import asyncio
import json
import os
import socket
import sys
import time

import aioquic
import aioquic.quic.connection as qc
from aioquic.asyncio.protocol import QuicConnectionProtocol
from aioquic.asyncio.server import serve
from aioquic.h3.connection import H3_ALPN, H3Connection
from aioquic.h3.events import DataReceived, HeadersReceived
from aioquic.quic.configuration import QuicConfiguration
from aioquic.quic.logger import QuicLogger

SIZE = 131072
BODY = os.urandom(SIZE)


class Server(QuicConnectionProtocol):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.h3 = H3Connection(self._quic)
        self.waiting = []  # responses to send one after another
        self.current = None

    def quic_event_received(self, event):
        for e in self.h3.handle_event(event):
            if isinstance(e, HeadersReceived):
                h = dict(e.headers)
                if b"i" in h.get(b"priority", b"").replace(b" ", b"").split(b","):
                    self.respond(e.stream_id)
                else:
                    self.waiting.append(e.stream_id)
                    self.waiting.sort()

    def respond(self, sid):
        self.h3.send_headers(sid, [(b":status", b"200"), (b"content-length", str(SIZE).encode())])
        self.h3.send_data(sid, BODY, end_stream=True)

    def transmit(self):
        while True:
            if self.waiting and (self.current is None or self.current.sender.buffer_is_empty):
                sid = self.waiting.pop(0)
                self.respond(sid)
                self.current = self._quic._streams[sid]
            super().transmit()
            if not (self.waiting and self.current.sender.buffer_is_empty):
                return


class Client(QuicConnectionProtocol):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.h3 = H3Connection(self._quic)
        self.packets, self.recs, self.t0, self.done = [], {}, 0, None

    def datagram_received(self, data, addr):
        super().datagram_received(data, addr)
        ev = self._quic._quic_logger._events
        nums, frames = [], []
        for e in ev:
            if e["name"] == "quic:packet_received":
                nums.append(e["data"]["header"].get("packet_number"))
                frames += [[f["stream_id"], f["offset"], f["raw"]["length"]] for f in e["data"]["frames"]
                           if f["frame_type"] == "stream"]
        ev.clear()
        self.packets.append([nums, frames])

    def quic_event_received(self, event):
        t = time.monotonic_ns()
        for e in self.h3.handle_event(event):
            r = self.recs.get(getattr(e, "stream_id", None))
            if r is None:
                continue
            if isinstance(e, DataReceived) and e.data:
                r["chunks"].append([t, len(e.data)])
                r["bytes"] += len(e.data)
            if e.stream_ended:
                r["end"] = t
                if all(x["end"] for x in self.recs.values()):
                    self.done.set_result(None)

    async def fetch(self, mode, objects):
        await self.ping()
        self.done = asyncio.get_running_loop().create_future()
        self.t0 = time.monotonic_ns()
        for i in range(objects):
            sid = self._quic.get_next_available_stream_id()
            self.recs[sid] = {"obj": i, "sid": sid, "bytes": 0, "end": 0, "chunks": []}
            head = [(b":method", b"GET"), (b":scheme", b"https"), (b":authority", b"test"), (b":path", b"/obj/%d" % i)]
            if mode == "h3i":
                head.append((b"priority", b"u=3, i"))
            self.h3.send_headers(sid, head, end_stream=True)
        self.transmit()
        await self.done


async def run_server(a):
    cfg = QuicConfiguration(is_client=False, alpn_protocols=H3_ALPN)
    cfg.load_cert_chain(a.cert, a.key)
    await serve(a.host, a.port, configuration=cfg, create_protocol=Server)
    print(json.dumps({"ready": True, "aioquic": aioquic.__version__}), flush=True)
    await asyncio.Future()


async def run_client(a):
    # A fixed connection window, so that about as much is in flight as Linux
    # allows the TCP runs. aioquic would otherwise double it as data is read.
    qc.MAX_WINDOW_GROWTH = 1
    cfg = QuicConfiguration(is_client=True, alpn_protocols=H3_ALPN, verify_mode=0, server_name="test",
                            max_data=a.window, max_stream_data=1 << 20, quic_logger=QuicLogger())
    loop = asyncio.get_running_loop()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, 33, 4 << 20)  # SO_RCVBUFFORCE
    sock.bind(("0.0.0.0", 0))
    conn = qc.QuicConnection(configuration=cfg)
    _, p = await loop.create_datagram_endpoint(lambda: Client(conn), sock=sock)
    p.connect((a.host, a.port))
    await p.wait_connected()
    await p.fetch(a.mode, a.objects)
    ms = lambda t: round((t - p.t0) / 1e6, 3)  # noqa: E731
    recs = [{**r, "end": ms(r["end"]), "chunks": [[ms(t), n] for t, n in r["chunks"]]} for r in p.recs.values()]
    print(json.dumps({"mode": a.mode, "objects": a.objects, "size": SIZE, "t0_ns": str(p.t0),
                      "ports": [sock.getsockname()[1]], "recs": recs, "packets": p.packets}))
    sys.stdout.flush()
    p.close()
    p.transmit()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("role", choices=["server", "client"])
    ap.add_argument("--host", default="10.30.0.2")
    ap.add_argument("--port", type=int, default=8443)
    ap.add_argument("--cert")
    ap.add_argument("--key")
    ap.add_argument("--mode", default="h3i", choices=["h3", "h3i"])
    ap.add_argument("--objects", type=int, default=6)
    ap.add_argument("--window", type=int, default=160 << 10)
    a = ap.parse_args()
    asyncio.run(run_server(a) if a.role == "server" else run_client(a))


if __name__ == "__main__":
    main()
