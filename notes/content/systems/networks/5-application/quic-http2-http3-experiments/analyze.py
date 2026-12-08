"""Per-stream head-of-line blocking from run.py's output.

For every run, the pcap that linkem wrote gives the time each server-to-client
TCP byte reached the client host; for HTTP/2 the reconstructed byte stream is
parsed into frames, which maps each byte to its HTTP/2 stream. The client's
log gives the time each byte reached the application. For each response:

  measured hold   max over its bytes of (delivered to the application - arrived
                  at the host): how long data that had arrived waited, which
                  under TCP includes waiting behind a hole in another stream
  per-stream hold the same maximum if bytes were released as soon as all
                  earlier bytes of the same response had arrived (the ordering
                  QUIC provides), computed from the same arrival times
  in-order hold   the same maximum if bytes were released as soon as all
                  earlier bytes of the connection had arrived (TCP's ordering),
                  a check that the computed TCP rule matches the measured hold

Usage: python3 analyze.py raw/rtt50.jsonl.gz [raw/rtt50.pcap] > summary.json
Needs numpy.
"""

import gzip
import json
import os
import struct
import sys

import numpy as np


def opener(path):
    return gzip.open(path, "rb") if path.endswith(".gz") else open(path, "rb")


def read_pcap(path):
    """Yields (t_ns, dport, seq, flags, payload) for each TCP packet."""
    with opener(path) as f:
        hdr = f.read(24)
        magic = struct.unpack("<I", hdr[:4])[0]
        assert magic == 0xA1B23C4D, hex(magic)
        while True:
            rec = f.read(16)
            if len(rec) < 16:
                return
            sec, nsec, incl, _ = struct.unpack("<IIII", rec)
            pkt = f.read(incl)
            ihl = (pkt[0] & 15) * 4
            if pkt[9] != 6:
                continue
            tcp = pkt[ihl:]
            sport, dport, seq = struct.unpack("!HHI", tcp[:8])
            off = (tcp[12] >> 4) * 4
            flags = tcp[13]
            total = struct.unpack("!H", pkt[2:4])[0]
            yield sec * 1_000_000_000 + nsec, dport, seq, flags, pkt[ihl + off:total]


def flows_from_pcap(path):
    """dport -> list of {"isn": int, "syn_t": ns, "segs": [(rel_seq, t_ns, payload)]}, oldest first.

    Client ports are reused across runs, so a port can carry several
    connections; each SYN-ACK starts a new one.
    """
    flows = {}
    for t, dport, seq, flags, payload in read_pcap(path):
        if flags & 0x12 == 0x12:  # SYN-ACK: a new connection on this client port
            flows.setdefault(dport, []).append({"isn": seq, "syn_t": t, "segs": []})
            continue
        if dport not in flows or not payload:
            continue
        fl = flows[dport][-1]
        rel = (seq - fl["isn"] - 1) % (1 << 32)
        fl["segs"].append((rel, t, payload))
    return flows


def assemble(fl):
    """Byte stream and per-byte first-arrival time (ns) of one connection."""
    n = max(r + len(p) for r, _, p in fl["segs"])
    data = bytearray(n)
    arr = np.full(n, np.inf)
    for rel, t, p in fl["segs"]:
        sl = slice(rel, rel + len(p))
        data[sl] = p
        arr[sl] = np.minimum(arr[sl], t)
    assert np.isfinite(arr).all(), "a byte never arrived"
    return bytes(data), arr


def h2_streams(data):
    """stream id -> array of connection byte offsets carrying its DATA payload."""
    out = {}
    i = 0
    while i + 9 <= len(data):
        ln = int.from_bytes(data[i:i + 3], "big")
        typ = data[i + 3]
        sid = int.from_bytes(data[i + 5:i + 9], "big") & 0x7FFFFFFF
        if typ == 0 and ln:
            out.setdefault(sid, []).append(np.arange(i + 9, i + 9 + ln))
        i += 9 + ln
    return {k: np.concatenate(v) for k, v in out.items()}


def delivered_at(chunks, nbytes):
    """Per-byte time (ms since t0) the application received it."""
    out = np.empty(nbytes)
    pos = 0
    for t, b in chunks:
        out[pos:pos + b] = t
        pos += b
    assert pos == nbytes, (pos, nbytes)
    return out


def flow_for(flows, port, t0):
    """The connection on `port` whose SYN-ACK came last before t0."""
    return max((f for f in flows[port] if f["syn_t"] < t0), key=lambda f: f["syn_t"])


def analyze(run, flows):
    t0 = int(run["t0_ns"])
    ms = lambda a: (a - t0) / 1e6  # noqa: E731
    res = []
    if run["mode"].startswith("h2"):
        data, arr = assemble(flow_for(flows, run["ports"][0], t0))
        conn_order = np.maximum.accumulate(arr)  # TCP: released once every earlier byte is in
        streams = h2_streams(data)
        for rec in run["recs"]:
            offs = streams[2 * rec["obj"] + 1]
            a = ms(arr[offs])
            res.append((rec, a, ms(conn_order[offs])))
    else:
        for rec, port in zip(run["recs"], run["ports"]):
            data, arr = assemble(flow_for(flows, port, t0))
            body = data.index(b"\r\n\r\n") + 4
            a = ms(arr[body:])
            res.append((rec, a, np.maximum.accumulate(a)))
    out = []
    for rec, a, tcp in res:
        d = delivered_at(rec["chunks"], len(a))
        per_stream = np.maximum.accumulate(a)
        out.append({
            "obj": rec["obj"],
            "first_arrival": round(float(a.min()), 2),
            "end": round(rec["end"], 2),
            "hold_measured": round(float((d - a).max()), 2),
            "hold_in_order": round(float((tcp - a).max()), 2),
            "hold_per_stream": round(float((per_stream - a).max()), 2),
            "end_per_stream": round(float(per_stream.max()), 2),
        })
    return out


def main():
    jl = sys.argv[1]
    pcap = sys.argv[2] if len(sys.argv) > 2 else jl.replace(".jsonl", ".pcap").replace(".pcap.gz", ".pcap")
    if not os.path.exists(pcap) and os.path.exists(pcap + ".gz"):
        pcap += ".gz"
    flows = flows_from_pcap(pcap)
    rows = [json.loads(l) for l in opener(jl)]
    env = rows[0]["environment"]
    runs = []
    for r in rows[1:]:
        if "recs" not in r:
            continue
        t0 = int(r["t0_ns"])
        runs.append({
            "mode": r["mode"], "rep": r["rep"], "lossy": r["lossy"],
            "drop_ms": [round((d["t_ns"] - t0) / 1e6, 2) for d in r["drops"]],
            "qdrops": len(r["qdrops"]),
            "streams": analyze(r, flows),
        })
    json.dump({"environment": env, "runs": runs}, sys.stdout, indent=None, separators=(",", ":"))
    print()


if __name__ == "__main__":
    main()
