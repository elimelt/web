"""Independent reference for the traceroute-replay figure's model: decode every
packet of figure.json with struct, pair each ICMP reply with the probe it
quotes, and rebuild the traceroute table and the path MTU estimate. The
figure's test (quartz-site/plugins/mdx/test/traceroute-replay.test.mjs)
checks the TypeScript model against figure_fixtures.json."""

import json
import os
import socket
import struct

HERE = os.path.dirname(os.path.abspath(__file__))


def csum_ok(b):
    if len(b) % 2:
        b += b"\0"
    s = sum(struct.unpack(f"!{len(b) // 2}H", b))
    while s >> 16:
        s = (s & 0xFFFF) + (s >> 16)
    return s == 0xFFFF


def ip(b):
    ver_ihl, tos, tot, ident, frag, ttl, proto, ck, src, dst = struct.unpack("!BBHHHBBH4s4s", b[:20])
    return {"ihl": (ver_ihl & 15) * 4, "len": tot, "id": ident, "df": bool(frag & 0x4000), "ttl": ttl,
            "proto": proto, "src": socket.inet_ntoa(src), "dst": socket.inet_ntoa(dst)}


def transport_key(h, rest):
    """The fields that identify a probe: UDP ports, or ICMP Echo id and sequence."""
    if h["proto"] == 17:
        sport, dport = struct.unpack("!HH", rest[:4])
        return ["udp", h["id"], sport, dport]
    typ, code, _, ident, seq = struct.unpack("!BBHHH", rest[:8])
    return ["icmp", ident, seq]


def decode(p):
    b = bytes.fromhex(p["hex"])
    h = ip(b)
    rest = b[h["ihl"]:]
    d = {"src": h["src"], "dst": h["dst"], "ttl": h["ttl"], "len": h["len"], "df": h["df"], "proto": h["proto"],
         "id": h["id"], "ip_ok": csum_ok(b[:h["ihl"]])}
    if p["out"]:
        d["key"] = transport_key(h, rest)
        return d
    typ, code, ck, word = struct.unpack("!BBHI", rest[:8])
    d.update({"type": typ, "code": code, "icmp_ok": csum_ok(rest), "icmp_len": len(rest)})
    if typ == 0:
        d["key"] = transport_key(h, rest)
        return d
    q = rest[8:]
    qh = ip(q)
    d["mtu"] = word & 0xFFFF if (typ, code) == (3, 4) else None
    d["quoted"] = {"src": qh["src"], "dst": qh["dst"], "ttl": qh["ttl"], "len": qh["len"], "proto": qh["proto"],
                   "id": qh["id"], "bytes": len(q)}
    d["key"] = transport_key(qh, q[qh["ihl"]:])
    return d


def replay(packets):
    dec = [decode(p) for p in packets]
    probes = [i for i, p in enumerate(packets) if p["out"]]
    steps = []
    for i in probes:
        key = dec[i]["key"]
        r = next((j for j, p in enumerate(packets) if not p["out"] and dec[j]["key"] == key), None)
        steps.append({"probe": i, "reply": r,
                      "rtt_us": None if r is None else round(packets[r]["t_us"] - packets[i]["t_us"], 1)})
    hops, reached = {}, False
    pmtu = 1500
    pmtu_trace = []
    for s in steps:
        pr = dec[s["probe"]]
        rp = dec[s["reply"]] if s["reply"] is not None else None
        hops.setdefault(pr["ttl"], []).append(None if rp is None else [rp["src"], s["rtt_us"]])
        if rp and (rp["type"] == 0 or (rp["type"], rp["code"]) == (3, 3)) and rp["src"] == pr["dst"]:
            reached = True
        if rp and (rp["type"], rp["code"]) == (3, 4):
            pmtu = min(pmtu, rp["mtu"])
        pmtu_trace.append(pmtu)
    return {"decoded": dec, "steps": steps, "hops": [[t, hops[t]] for t in sorted(hops)], "reached": reached,
            "pmtu": pmtu_trace}


fig = json.load(open(os.path.join(HERE, "figure.json")))
out = {k: replay(fig[k]) for k in ("udp", "icmp", "pmtud")}
with open(os.path.join(HERE, "figure_fixtures.json"), "w") as f:
    json.dump(out, f, separators=(",", ":"))
for k, v in out.items():
    print(k, v["reached"], v["pmtu"][-1], [(t, [h[0] if h else None for h in hs]) for t, hs in v["hops"]])
print(json.dumps(out["pmtud"]["decoded"][1]))
