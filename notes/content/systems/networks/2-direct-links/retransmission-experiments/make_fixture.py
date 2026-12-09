"""Write the figure test's fixture from the Python reference model.

  python3 make_fixture.py ../../../../../quartz-site/plugins/mdx/test/arq-trace.fixture.json
"""

import json
import sys

import arq_model as m

CASES = [
    # proto, W, a, p, seed, timeout
    ("gbn", 1, 4, 0.1, 1, 10),
    ("gbn", 12, 4, 0.1, 1, 10),
    ("sr", 12, 4, 0.1, 1, 10),
    ("gbn", 6, 3, 0.2, 7, 6),
    ("sr", 6, 3, 0.2, 7, 6),
    ("sr", 24, 2, 0.3, 5, 6),
    ("gbn", 24, 8, 0.05, 2, 18),
    ("sr", 9, 0, 0.15, 3, 2),
]
HORIZON = 400
LONG = 20000

out = {"horizon": HORIZON, "traces": [], "long": []}
for proto, W, a, p, seed, to in CASES:
    sends, delivered = m.simulate(proto, W, a, p, seed, HORIZON, to)
    out["traces"].append({
        "proto": proto, "W": W, "a": a, "p": p, "seed": seed, "timeout": to,
        # outcome codes: L lost, N new, D discard, U dup, F still in flight
        "sends": [[t, s, k, {"lost": "L", "new": "N", "discard": "D", "dup": "U", "pending": "F"}[o]]
                  for t, s, k, o in sends],
        "delivered": delivered,
    })
for proto, W, a, p, seed, to in CASES:
    out["long"].append({"proto": proto, "W": W, "a": a, "p": p, "seed": seed, "timeout": to,
                        "eff": m.efficiency(proto, W, a, p, seed, LONG, to),
                        "closed": m.closed_form(proto, W, a, p, to)})
out["long_horizon"] = LONG
out["loss_u"] = [[s, q, k, m.loss_u(s, q, k)] for s in (0, 1, 4294967295) for q in (0, 1, 77, 100000) for k in (0, 1, 5)]
with open(sys.argv[1], "w") as f:
    json.dump(out, f, separators=(",", ":"))
