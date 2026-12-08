"""Summarise results.jsonl against the pipelined-transfer model.

Model for the chain: the last replica holds the last byte at
    B/T + (R - 1) * s/T + R * L
where s is the forwarding unit; GFS's B/T + R*L is the limit s -> 0.
For the star, the client's uplink carries R*B bytes: R*B/T + L.

    python3 summarize.py results.jsonl
"""
import collections
import json
import statistics
import sys

rows = collections.OrderedDict()
for line in open(sys.argv[1]):
    r = json.loads(line)
    key = (r["topology"], r["piece"], r["replicas"], r["latency_ms"], r["bytes"], r["rate_mbps"])
    rows.setdefault(key, []).extend(r["elapsed_ms"])

print(f"{'topology':8} {'piece':>8} {'R':>2} {'L ms':>5} {'n':>3} {'model ms':>9} {'median':>8} {'min':>8} {'max':>8} {'excess':>7}")
for (topo, s, R, L, B, mbps), xs in rows.items():
    T = mbps * 1e6 / 8 / 1e3  # bytes per ms
    if topo == "chain":
        model = B / T + (R - 1) * s / T + R * L
    else:
        model = R * B / T + L
    med = statistics.median(xs)
    print(f"{topo:8} {s:>8} {R:>2} {L:>5} {len(xs):>3} {model:9.2f} {med:8.2f} {min(xs):8.2f} {max(xs):8.2f} {med - model:7.2f}")
