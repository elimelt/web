"""The lost packet and its second copy in one captured HTTP/2 run: the TCP
sequence numbers (relative to the start of the connection) that linkem's capture
shows for the bytes that filled the hole.

    python3 first_and_second_copy.py raw/h3-a.jsonl
"""

import json
import os
import sys

from analyze import flow_for, flows_from_pcap

rows = [json.loads(line) for line in open(sys.argv[1])][1:]
flows = flows_from_pcap(os.path.splitext(sys.argv[1])[0] + ".pcap")
for r in rows:
    if r["mode"] != "h2i" or not r["lossy"]:
        continue
    due = 0
    for rel, t, data in flow_for(flows, r["ports"][0], int(r["t0_ns"]))["segs"]:
        if rel < due:  # a segment below the highest seen: the second copy
            print(f"rep {r['rep']}: bytes {rel} to {rel + len(data) - 1}, dropped at {(r['drops'][0]['t_ns'] - int(r['t0_ns'])) / 1e6:.1f} ms, "
                  f"second copy at {(t - int(r['t0_ns'])) / 1e6:.1f} ms")
        due = max(due, rel + len(data))
