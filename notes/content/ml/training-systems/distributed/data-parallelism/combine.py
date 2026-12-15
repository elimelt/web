"""Collect the headline numbers of every experiment into results.json (small;
the full summaries are results-timing.json and results-compress.json, the raw
outputs are in runs/). Run from this folder after summarize.py and
summarize_compress.py: python3 combine.py
"""

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def rd(name):
    with open(os.path.join(HERE, name)) as f:
        return json.load(f)


t = rd("results-timing.json")
c = rd("results-compress.json")
eq = rd("runs/equivalence.json")
acc = rd("runs/accum.json")
fu = rd("runs/find_unused.json")
keep = ("step", "backward", "compute_span", "exposed", "first_launch", "last_bucket_duration", "comm_busy",
        "comm_end_minus_bwd1", "buckets", "bucket_MiB", "layout_matches_rule", "wchar_MiB")
out = {
    "env": t["env"],
    "timing_ms_mean_of_seed_medians_with_range": {
        "seeds": t["seeds"],
        "local": t["local"],
        "comm_only": t["comm"],
        "alpha_beta_fit": t["alpha_beta_fit"],
        "configs": {k: {f: v[f] for f in keep if f in v} for k, v in t["configs"].items()},
    },
    "equivalence": eq,
    "accumulation_bytes": [r for r in acc if "allreduce_calls" in r or "value" in r],
    "find_unused_parameters": fu,
    "compression": c["hooks"],
    "b_simple": c["b_simple"],
}
with open(os.path.join(HERE, "results.json"), "w") as f:
    json.dump(out, f, indent=1)
print(f"results.json: {os.path.getsize(os.path.join(HERE, 'results.json'))} bytes")
