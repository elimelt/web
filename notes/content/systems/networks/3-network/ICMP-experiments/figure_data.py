"""Write figure.json, the packets the traceroute-replay figure replays: the
first run of each capture in raw/ (UDP traceroute, ICMP traceroute, path MTU
discovery), as IP packets in hex with times in microseconds from the first.
Probes are cut to their first 64 bytes (the figure reads only their headers);
ICMP replies are kept whole so the figure can verify their checksums."""

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def pack(packets):
    t0 = packets[0][0]
    out = []
    for t, outgoing, hexs in packets:
        n = len(hexs) // 2
        out.append({"t_us": round((t - t0) * 1e6, 1), "out": outgoing, "len": n,
                    "hex": hexs[:128] if outgoing else hexs})
    return out


tr = json.load(open(os.path.join(HERE, "raw/traceroutes.json")))
pm = json.load(open(os.path.join(HERE, "raw/pmtud.json")))
fig = {
    "source": "packets captured on h1's interface (AF_PACKET) in run 1 of raw/traceroutes.json and raw/pmtud.json",
    "udp": pack(tr["udp"][0]["packets"]),
    "icmp": pack(tr["icmp"][0]["packets"]),
    "pmtud": pack(pm[0]["packets"]),
}
with open(os.path.join(HERE, "figure.json"), "w") as f:
    json.dump(fig, f, separators=(",", ":"))
print({k: len(v) for k, v in fig.items() if k != "source"}, os.path.getsize(os.path.join(HERE, "figure.json")), "bytes")
