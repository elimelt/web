"""Run the figure's scenarios through resolver.py against authserver.py.

Usage: python3 run_scenarios.py PORT OUT.json
Starts authserver.py on 127.53.0.1-7:PORT, runs every scenario in every cache
mode, and writes the query traces, cache snapshots and totals.
"""
import json
import os
import subprocess
import sys
import time

import dns.zone

from authserver import HERE, ZONES
from resolver import run

SCENARIOS = {
    "referrals": {
        "lookups": [
            {"t": 0, "name": "www.example.com."},
            {"t": 30, "name": "mail.example.com."},
            {"t": 60, "name": "www.example.org."},
            {"t": 90, "name": "www.example.com."},
            {"t": 400, "name": "www.example.com."},
            {"t": 4000, "name": "www.example.com."},
        ],
    },
    "negative": {
        "search": ["corp.example.com", "example.com"],
        "ndots": 1,
        "lookups": [
            {"t": 0, "name": "intranet"},
            {"t": 20, "name": "intranet"},
            {"t": 40, "name": "wwww.example.com"},
            {"t": 60, "name": "wwww.example.com"},
            {"t": 80, "name": "printr"},
            {"t": 1000, "name": "intranet"},
        ],
    },
}
MODES = ["none", "positive", "full"]


def zone_records():
    out = []
    for fname, (origin, addr) in ZONES.items():
        z = dns.zone.from_file(os.path.join(HERE, "zones", fname), origin=origin, relativize=False)
        for name, ttl, rd in z.iterate_rdatas():
            out.append({"zone": origin, "server": addr, "name": name.to_text(), "ttl": ttl,
                        "type": dns.rdatatype.to_text(rd.rdtype), "data": rd.to_text()})
    return out


def main():
    port, path = int(sys.argv[1]), sys.argv[2]
    srv = subprocess.Popen([sys.executable, os.path.join(HERE, "authserver.py"), str(port)], stdout=subprocess.PIPE, text=True)
    try:
        assert srv.stdout.readline().strip() == "ready"
        result = {"zones": zone_records(), "scenarios": {}}
        for key, sc in SCENARIOS.items():
            result["scenarios"][key] = {"spec": sc, "modes": {}}
            for mode in MODES:
                trace = run(port, sc, mode)
                q = sum(1 for lk in trace for e in lk["events"] if e["kind"] == "query")
                nx = sum(1 for lk in trace for e in lk["events"] if e.get("response") == "nxdomain")
                result["scenarios"][key]["modes"][mode] = {"queries": q, "nxdomain": nx, "lookups": trace}
                print(f"{key:10s} {mode:9s} queries={q:3d} nxdomain={nx}", file=sys.stderr)
    finally:
        srv.kill()
    with open(path, "w") as f:
        json.dump(result, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
