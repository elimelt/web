"""Summarizes run_fencing.sh output (JSON lines on stdin) into fencing.json.

  python3 summarize_fencing.py < fencing.jsonl
"""

import json
import sys

rows = [json.loads(l) for l in sys.stdin if l.startswith("{")]
out = []
for fenced in (0, 1, 2):
    for pause in (0.5, 2.0):
        rs = [r for r in rows if r["fenced"] == fenced and r["pause_ttl"] == pause]
        if not rs:
            continue
        acked = sum(r["acked"] for r in rs)
        out.append({
            "fenced": fenced, "pause_ttl": pause, "runs": len(rs),
            "pauses": sum(r["pauses"] for r in rs),
            "acked": acked, "lost": sum(r["lost"] for r in rs),
            "lost_per_run": [r["lost"] for r in rs],
            "lost_pct": round(100 * sum(r["lost"] for r in rs) / acked, 2),
            "stale_writes_seen": sum(r["stale_writes_seen"] for r in rs),
            "rejected": sum(r["rejected"] for r in rs),
            "aborted_by_lease_check": sum(r["aborted"] for r in rs),
        })
json.dump({"runs": rows, "summary": out}, open("fencing.json", "w"), indent=1)
for o in out:
    print(json.dumps(o))
