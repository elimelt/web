"""Cut the round-trip times the map uses out of Microsoft's table.

The input is azure-network-latency.md from the azure-docs repository, dated
30 July 2026: the median over 30 days, in ms, for each pair of regions. The
row is where the probe starts and the column where it goes.

usage: python3 azure_rtt.py azure-network-latency.md > azure-rtt.json
"""
import json, sys

PLACES = {
    "California": "West US", "Iowa": "Central US", "Toronto": "Canada Central",
    "Virginia": "East US", "São Paulo": "Brazil South", "Ireland": "North Europe",
    "Netherlands": "West Europe", "Johannesburg": "South Africa North",
    "Pune": "Central India", "Singapore": "Southeast Asia", "Tokyo": "Japan East",
    "Sydney": "Australia East",
}

rtt, columns = {}, []
for line in open(sys.argv[1], encoding="utf-8"):
    if not line.startswith("|") or line.startswith("|---"):
        continue
    cells = [c.strip() for c in line.strip().strip("|").split("|")]
    if cells[0] == "Source":
        columns = cells[1:]
        continue
    for there, ms in zip(columns, cells[1:]):
        if ms:
            old = rtt.setdefault((cells[0], there), int(ms))
            assert old == int(ms), (cells[0], there)

names = list(PLACES)
table = [[None if a == b else rtt[PLACES[a], PLACES[b]] for b in names] for a in names]
print(json.dumps({"places": PLACES, "rtt": table}, ensure_ascii=False))
