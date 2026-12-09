"""Long-run efficiencies from the slot model quoted in the note.

  python3 sim_tables.py > sim_tables.json
"""
import json
import statistics as st

import arq_model as m

A, T_O, H, SEEDS = 4, 11, 100_000, (1, 2, 3, 4, 5)
out = {"a": A, "timeout": T_O, "horizon": H, "seeds": list(SEEDS), "rows": []}
for proto, W in [("gbn", 1), ("gbn", 12), ("gbn", 32), ("sr", 9), ("sr", 12), ("sr", 16), ("sr", 20), ("sr", 24), ("sr", 32), ("sr", 64)]:
    for p in (0.02, 0.05, 0.1, 0.2):
        xs = [m.efficiency(proto, W, A, p, s, H, T_O) for s in SEEDS]
        out["rows"].append({"proto": proto, "W": W, "p": p, "mean": st.mean(xs), "min": min(xs), "max": max(xs),
                            "closed_form": m.closed_form(proto, W, A, p, T_O)})
json.dump(out, open("sim_tables.json", "w"), indent=1)
for r in out["rows"]:
    print(f'{r["proto"]} W={r["W"]:2d} p={r["p"]:.2f} sim={r["mean"]:.4f} [{r["min"]:.4f},{r["max"]:.4f}] cf={r["closed_form"]:.4f}')
