"""Instrumented page-load client: one HTML document, then N objects.

    python3 client.py --host 10.20.0.2 --mode h11 --k 6 --objects 30 --reps 1

Modes (all over real kernel TCP, no TLS):
    h10   HTTP/1.0: every request on a new connection, closed by the server
          after the response; up to k connections at once.
    h11   HTTP/1.1 persistent connections, one request in flight per
          connection (no pipelining); the HTML's connection is reused and
          k - 1 more are opened when the HTML has arrived.
    h2    HTTP/2 with prior knowledge on one connection; all object requests
          are sent together once the HTML has arrived. The client advertises
          a 6 MiB stream window and a 15 MiB connection window, so HTTP/2
          flow control never limits a transfer here.

The objects are requested only after the whole HTML has arrived, as if the
page referenced them. Every timestamp is milliseconds since the page load
began. Prints one JSON object per page load.
"""

import argparse
import asyncio
import json
import time

import h2.config
import h2.connection
import h2.events
import h2.settings

T0 = 0.0


def now():
    return (time.perf_counter() - T0) * 1e3


class H1Conn:
    """One TCP connection that carries HTTP/1.x requests."""

    count = 0

    def __init__(self, host, port):
        self.host, self.port = host, port
        H1Conn.count += 1
        self.id = H1Conn.count

    async def open(self):
        self.t_open = now()
        self.r, self.w = await asyncio.open_connection(self.host, self.port)
        self.t_conn = now()

    async def get(self, path, version):
        req = f"GET {path} HTTP/{version}\r\nHost: {self.host}\r\n"
        if version == "1.1":
            req += "Connection: keep-alive\r\n"
        self.w.write((req + "\r\n").encode())
        t_req = now()
        head = await self.r.readuntil(b"\r\n\r\n")
        t_first = now()
        status = int(head.split(b" ", 2)[1])
        length = None
        for line in head.split(b"\r\n")[1:]:
            name, _, value = line.partition(b":")
            if name.strip().lower() == b"content-length":
                length = int(value)
        body = await self.r.readexactly(length) if length is not None else await self.r.read()
        return {"status": status, "bytes": len(body), "req": t_req, "first": t_first, "end": now()}

    def close(self):
        self.w.close()


async def load_h1(host, port, n, k, version, html=True):
    """version "1.0": a new connection per request; "1.1": persistent."""
    records = []
    paths = [f"/obj/{i}" for i in range(n)]
    reuse = None
    if html:
        c = H1Conn(host, port)
        await c.open()
        rec = await c.get("/index.html", version)
        rec.update(obj="html", conn=c.id, open=c.t_open, connected=c.t_conn, queued=0.0)
        records.append(rec)
        if version == "1.1":
            reuse = c
        else:
            c.close()
    queue = list(paths)
    t_queued = now()

    async def worker(conn):
        while queue:
            path = queue.pop(0)
            fresh = conn is None or version == "1.0"
            if fresh:
                conn = H1Conn(host, port)
                await conn.open()
            rec = await conn.get(path, version)
            rec.update(obj=int(path.rsplit("/", 1)[1]), conn=conn.id, queued=t_queued,
                       open=conn.t_open if fresh else None, connected=conn.t_conn if fresh else None)
            records.append(rec)
            if version == "1.0":
                conn.close()
                conn = None
        if conn is not None:
            conn.close()

    await asyncio.gather(*[worker(reuse if i == 0 else None) for i in range(k)])
    return records


async def load_h2(host, port, n, html=True):
    cfg = h2.config.H2Configuration(client_side=True, header_encoding="utf-8")
    conn = h2.connection.H2Connection(cfg)
    conn.local_settings = h2.settings.Settings(client=True, initial_values={
        h2.settings.SettingCodes.INITIAL_WINDOW_SIZE: 6 << 20,
        h2.settings.SettingCodes.ENABLE_PUSH: 0,
    })
    t_open = now()
    r, w = await asyncio.open_connection(host, port)
    t_conn = now()
    conn.initiate_connection()
    conn.increment_flow_control_window((15 << 20) - 65535)
    w.write(conn.data_to_send())
    streams = {}  # stream id -> record
    pending = set()

    def request(path, obj, queued):
        sid = conn.get_next_available_stream_id()
        conn.send_headers(sid, [(":method", "GET"), (":path", path), (":scheme", "http"),
                                (":authority", host)], end_stream=True)
        streams[sid] = {"obj": obj, "conn": 1, "queued": queued, "req": now(), "bytes": 0,
                        "open": None, "connected": None}
        pending.add(sid)

    async def reader():
        while pending:
            data = await r.read(1 << 16)
            if not data:
                raise ConnectionError("server closed the connection")
            t = now()
            for ev in conn.receive_data(data):
                if isinstance(ev, h2.events.ResponseReceived):
                    rec = streams[ev.stream_id]
                    rec["first"] = t
                    rec["status"] = int(dict(ev.headers)[":status"])
                elif isinstance(ev, h2.events.DataReceived):
                    streams[ev.stream_id]["bytes"] += len(ev.data)
                    conn.acknowledge_received_data(ev.flow_controlled_length, ev.stream_id)
                elif isinstance(ev, h2.events.StreamEnded):
                    streams[ev.stream_id]["end"] = t
                    pending.discard(ev.stream_id)
            out = conn.data_to_send()
            if out:
                w.write(out)

    if html:
        request("/index.html", "html", 0.0)
        streams[1].update(open=t_open, connected=t_conn)
        w.write(conn.data_to_send())
        await reader()
    t_queued = now()
    for i in range(n):
        request(f"/obj/{i}", i, t_queued)
    w.write(conn.data_to_send())
    if not html:
        first = min(streams)
        streams[first].update(open=t_open, connected=t_conn)
    await reader()
    conn.close_connection()
    w.write(conn.data_to_send())
    w.close()
    return list(streams.values())


async def one_load(a):
    global T0
    H1Conn.count = 0
    T0 = time.perf_counter()
    if a.mode == "h2":
        recs = await load_h2(a.host, a.h2_port, a.objects, html=not a.no_html)
    else:
        recs = await load_h1(a.host, a.h1_port, a.objects, a.k, "1.0" if a.mode == "h10" else "1.1",
                             html=not a.no_html)
    plt = max(r["end"] for r in recs)
    bad = [r for r in recs if r["status"] != 200 or r["bytes"] != a.size]
    if bad:
        raise SystemExit(f"bad responses: {bad[:2]}")
    for r in recs:
        for key in ("open", "connected", "queued", "req", "first", "end"):
            if r.get(key) is not None:
                r[key] = round(r[key], 3)
        del r["status"], r["bytes"]
    return {"mode": a.mode, "k": 1 if a.mode == "h2" else a.k, "plt_ms": round(plt, 3),
            "conns": len({r["conn"] for r in recs if r["open"] is not None}), "records": recs}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="10.20.0.2")
    ap.add_argument("--h1-port", type=int, default=8080)
    ap.add_argument("--h2-port", type=int, default=8081)
    ap.add_argument("--mode", choices=["h10", "h11", "h2"], required=True)
    ap.add_argument("--k", type=int, default=1)
    ap.add_argument("--objects", type=int, default=30)
    ap.add_argument("--size", type=int, default=20480)
    ap.add_argument("--reps", type=int, default=1)
    ap.add_argument("--gap", type=float, default=0.3, help="seconds between page loads")
    ap.add_argument("--no-html", action="store_true", help="fetch the objects only (curl comparison)")
    a = ap.parse_args()
    for i in range(a.reps):
        if i:
            time.sleep(a.gap)
        print(json.dumps(asyncio.run(one_load(a))), flush=True)


if __name__ == "__main__":
    main()
