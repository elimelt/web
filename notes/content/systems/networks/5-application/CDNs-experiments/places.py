"""Cuts the map figure's data out of two public files.

  azure-network-latency.md  Microsoft's table of median round trips between its
      regions, 30 days up to 30 July 2026 (CC BY 4.0), from
      github.com/MicrosoftDocs/azure-docs, articles/networking/
  ne_110m_land.geojson      Natural Earth land outlines (public domain), from
      github.com/nvkelso/natural-earth-vector, geojson/

    python3 places.py azure-network-latency.md ne_110m_land.geojson

writes places.json (13 cities, the round trip between every two) and
land.json (outlines in tenths of a degree, thinned to about half a degree).
"""

import json
import math
import re
import sys

# city: the region that stands for it, and the city's own position
CITIES = {
    "Auckland": ("New Zealand North", -36.85, 174.76),
    "Dubai": ("UAE North", 25.20, 55.27),
    "Hong Kong": ("East Asia", 22.32, 114.17),
    "Johannesburg": ("South Africa North", -26.20, 28.05),
    "London": ("UK South", 51.51, -0.13),
    "Pune": ("Central India", 18.52, 73.86),
    "Querétaro": ("Mexico Central", 20.59, -100.39),
    "San Francisco": ("West US", 37.78, -122.42),
    "São Paulo": ("Brazil South", -23.55, -46.63),
    "Singapore": ("Southeast Asia", 1.29, 103.85),
    "Sydney": ("Australia East", -33.87, 151.21),
    "Tokyo": ("Japan East", 35.68, 139.69),
    "Washington": ("East US", 38.90, -77.04),
}


def table(path):
    """{source region: {destination region: ms}}"""
    out, head = {}, None
    for line in open(path, encoding="utf-8"):
        if not line.startswith("|"):
            head = None
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if head is None:
            head = cells
            continue
        for region, ms in zip(head[1:], cells[1:]):
            if re.fullmatch(r"\d+", ms):
                out.setdefault(cells[0], {})[region] = int(ms)
    return out


def thin(ring, tolerance):
    """Douglas and Peucker's line simplification, in degrees."""
    if len(ring) < 3:
        return ring
    (x1, y1), (x2, y2) = ring[0], ring[-1]
    length = math.hypot(x2 - x1, y2 - y1)
    worst, at = 0, 0
    for i in range(1, len(ring) - 1):
        x, y = ring[i]
        d = (abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / length if length
             else math.hypot(x - x1, y - y1))
        if d > worst:
            worst, at = d, i
    if worst <= tolerance:
        return [ring[0], ring[-1]]
    return thin(ring[:at + 1], tolerance)[:-1] + thin(ring[at:], tolerance)


def land(path):
    rings = []
    for feature in json.load(open(path))["features"]:
        shape = feature["geometry"]
        for polygon in [shape["coordinates"]] if shape["type"] == "Polygon" else shape["coordinates"]:
            ring = thin([tuple(p[:2]) for p in polygon[0]], 0.45)
            if len(ring) > 4:
                rings.append([round(v * 10) for p in ring[:-1] for v in p])
    return rings


def main():
    ms = table(sys.argv[1])
    places = [{"name": n, "region": r, "lat": lat, "lon": lon} for n, (r, lat, lon) in CITIES.items()]
    # The two directions differ by 7 ms at most. Keep their mean.
    rtt = [[0 if a is b else round((ms[a["region"]][b["region"]] + ms[b["region"]][a["region"]]) / 2) for b in places]
           for a in places]
    json.dump({"places": places, "rtt": rtt}, open("places.json", "w"), ensure_ascii=False, indent=None)
    rings = land(sys.argv[2])
    json.dump(rings, open("land.json", "w"), separators=(",", ":"))
    print(len(rings), "outlines,", sum(len(r) for r in rings) // 2, "points")


if __name__ == "__main__":
    main()
