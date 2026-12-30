"""The loads the figure draws: the median run of each kind at 100 Mbit/s.

    python3 figure_loads.py <data.json of the figure>

Reads waterfalls.json. Every response becomes a row: the lane it is drawn in,
then connect, connected, request, first byte and last byte in ms. Without a
new connection the first two are null. HTTP/1.x has a lane per connection
open at the time; HTTP/2 has one per request, and the HTML (lane -1) uses the
whole height.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ORDER = ["h10-1", "h11-1", "h10-6", "h11-6", "h2-1"]


def lanes(kind, recs):
    free = []  # when each lane is free again
    owner = {}  # connection -> lane
    rows = []
    for obj, conn, _, opened, connected, req, first, end in sorted(recs, key=lambda r: (r[5], r[0])):
        if kind == "h2-1":
            lane = obj
        elif conn in owner:
            lane = owner[conn]
        else:
            lane = next((i for i, t in enumerate(free) if t <= opened + 0.05), len(free))
            free += [0] * (lane == len(free))
            owner[conn] = lane
        if kind != "h2-1":
            free[lane] = end if kind.startswith("h10") else float("inf")
        rows.append([lane, opened if opened >= 0 else None, connected if connected >= 0 else None, req, first, end])
    return rows


def main(out):
    paths = json.load(open(os.path.join(HERE, "waterfalls.json")))["paths"]
    data = {str(rtt): {k: {"ms": paths[f"{rtt}-100"][k]["plt"][0], "rows": lanes(k, paths[f"{rtt}-100"][k]["recs"])}
                       for k in ORDER} for rtt in (10, 50, 100)}
    json.dump(data, open(out, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1])
