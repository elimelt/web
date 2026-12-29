"""Checks rto.py by hand, and against what Linux held for the recorded connection.

  python3 test_rto.py
"""
import json
import os

from read_connection import rows
from rto import Timer

HERE = os.path.dirname(os.path.abspath(__file__))
t = Timer()
t.sample(100)
assert (t.srtt, t.var, t.rto()) == (100, 50, 300)
t.sample(120)
assert (t.srtt, t.var, t.rto()) == (102.5, 42.5, 272.5)

# Feed it the round trips the list shows: each ACK against the newest segment it
# reports for the first time, never one that was sent twice (Karn's rule).
seg = list(rows(open(f"{HERE}/connection.txt")))
info = json.load(open(f"{HERE}/connection-info.json"))["tcp_info"]
mine, seen = Timer(), set()
mine.sample(seg[1]["ms"] - seg[0]["ms"])
first = mine.srtt, mine.rto()
for i, r in enumerate(seg):
    if r["sent"] or "S" in r["flags"]:
        continue
    has = lambda s: s["end"] <= r["ack"] or any(a <= s["seq"] and s["end"] <= b for a, b in r.get("sack", []))
    new = [s for s in seg[:i] if s["sent"] and s.get("end", 0) > s.get("seq", 0) and s["seq"] not in seen and has(s)]
    seen.update(s["seq"] for s in new)
    fresh = [s for s in new if sum(x["sent"] and x.get("seq") == s["seq"] for x in seg[:i]) == 1]
    if fresh:
        mine.sample(r["ms"] - fresh[-1]["ms"])
last = info[-1]
print(f"after the handshake: srtt {first[0]:.1f} ms, rto {first[1]:.0f} ms; Linux: {info[0]['rtt'] / 1000:.1f}, {info[0]['rto'] / 1000:.0f}")
print(f"before the silence:  srtt {mine.srtt:.1f} ms, rto {mine.rto():.0f} ms; Linux: {last['rtt'] / 1000:.1f}, {last['rto'] / 1000:.0f}")
assert abs(mine.srtt - last["rtt"] / 1000) < 0.2
print("ok")
