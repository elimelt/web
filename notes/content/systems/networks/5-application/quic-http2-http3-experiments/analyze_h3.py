"""Held responses and waits in run_h3.py's runs, for both transports.

For the HTTP/2 runs this is analyze.py unchanged. For HTTP/3 the arrival time of
a byte is the time linkem's capture shows its datagram reaching the client host
(the nth datagram of the capture is the nth the client read), and the client's
log says which stream bytes that datagram held. A response is held when some of
its data waited more than 10 ms between arriving and being handed over.

Usage: python3 analyze_h3.py raw/h3-a.jsonl [...] > h3-summary.json    (numpy)
"""

import json
import os
import statistics
import struct
import sys

import numpy as np

from analyze import analyze, delivered_at, flows_from_pcap, opener

HOLD_MS = 10.0
SIZE = 131072


def udp_arrivals(path):
    """client port -> arrival times (ns) of the server's datagrams, in order."""
    out = {}
    with opener(path) as f:
        f.read(24)
        while len(rec := f.read(16)) == 16:
            sec, nsec, incl, _ = struct.unpack("<IIII", rec)
            pkt = f.read(incl)
            if pkt[9] == 17:
                ihl = (pkt[0] & 15) * 4
                out.setdefault(struct.unpack("!H", pkt[ihl + 2:ihl + 4])[0], []).append(sec * 10**9 + nsec)
    return out


def analyze_quic(run, udp):
    t0 = int(run["t0_ns"])
    times = [t for t in udp[run["ports"][0]] if t0 - 2e9 < t < t0 + 20e9]
    assert len(times) >= len(run["packets"]), (len(times), len(run["packets"]))
    arrived = {r["sid"]: np.full(SIZE + 4096, np.inf) for r in run["recs"]}
    for t, (_, frames) in zip(times, run["packets"]):
        for sid, off, n in frames:
            if sid in arrived:
                a = arrived[sid][off:off + n]
                np.minimum(a, (t - t0) / 1e6, out=a)
    out = []
    for r in run["recs"]:
        a = arrived[r["sid"]]
        a = a[:np.isfinite(a).sum()][-SIZE:]  # the response body, after its two frame headers
        assert np.isfinite(a).all() and len(a) == SIZE
        d = delivered_at(r["chunks"], SIZE)
        out.append({"obj": r["obj"], "end": r["end"], "hold_measured": float((d - a).max()),
                    "hold_per_stream": float((np.maximum.accumulate(a) - a).max()),
                    "early_ms": float((a - d).max())})
    return out


def repair(run):
    """The gap in packet numbers and the packet that carried its bytes again."""
    seen, have = [], {}
    for nums, frames in run["packets"]:
        seen += [n for n in nums if n is not None]
        for sid, off, n in frames:
            late = have.get(sid, 0) > off
            have[sid] = max(have.get(sid, 0), off + n)
            if late:
                lost = sorted(set(range(min(seen), max(seen))) - set(seen))
                return {"lost_packet": lost, "stream": sid, "offset": off, "length": n, "again_in": nums[-1]}


def spread(xs):
    return {"median": round(statistics.median(xs), 1), "min": round(min(xs), 1), "max": round(max(xs), 1)}


def main():
    runs, envs = [], []
    for path in sys.argv[1:]:
        pcap = os.path.splitext(path)[0] + ".pcap"
        rows = [json.loads(line) for line in opener(path)]
        envs.append(rows[0]["environment"])
        tcp, udp = flows_from_pcap(pcap), udp_arrivals(pcap)
        for r in rows[1:]:
            s = analyze_quic(r, udp) if r["mode"][1] == "3" else analyze(r, tcp)
            assert not r["qdrops"] and len(r["drops"]) == r["lossy"]
            runs.append({"mode": r["mode"], "lossy": r["lossy"], "streams": s, "repair": repair(r) if r["mode"][1] == "3" and r["lossy"] else None})
    out = {"hold_threshold_ms": HOLD_MS, "environment": envs[0], "modes": {}}
    for mode in dict.fromkeys(r["mode"] for r in runs):
        lossy = [r["streams"] for r in runs if r["mode"] == mode and r["lossy"]]
        clean = [r["streams"] for r in runs if r["mode"] == mode and not r["lossy"]]
        out["modes"][mode] = {
            "runs": len(lossy),
            "held": spread([sum(s["hold_measured"] > HOLD_MS for s in x) for x in lossy]),
            "held_every_run": [sum(s["hold_measured"] > HOLD_MS for s in x) for x in lossy],
            "longest_wait_ms": spread([max(s["hold_measured"] for s in x) for x in lossy]),
            "clean_longest_wait_ms": round(max(s["hold_measured"] for x in clean for s in x), 1),
            "end_ms": spread([max(s["end"] for s in x) for x in lossy]),
            "clean_end_ms": spread([max(s["end"] for s in x) for x in clean]),
        }
    out["repair_examples"] = [r["repair"] for r in runs if r["repair"]][:3]
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
