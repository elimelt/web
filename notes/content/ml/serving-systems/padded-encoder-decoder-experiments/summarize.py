"""Summarize raw/enc-*.json and raw/dec-*.json into cost_model.json.

Times are in milliseconds. For each model and sequence length the encoder
blocks keep the median, minimum and maximum over runs; the stem is the median
time of the two convolutions on the full 3000-frame spectrogram.

Usage: python summarize.py   (from this directory)
"""
import json, statistics as st
from pathlib import Path

here = Path(__file__).parent
out = {"models": {}, "decoder": {}}
for m in ["tiny", "base", "small"]:
    e = json.loads((here / "raw" / f"enc-{m}.json").read_text())
    Ts = sorted(int(t) for t in e["blocks"])
    ms = lambda xs: [round(x * 1e3, 1) for x in xs]
    out["models"][m] = {
        "d": e["d"], "heads": e["heads"], "layers": e["layers"], "runs": e["runs"],
        "T": Ts,
        "median": [round(st.median(e["blocks"][str(t)]) * 1e3, 1) for t in Ts],
        "min": [min(ms(e["blocks"][str(t)])) for t in Ts],
        "max": [max(ms(e["blocks"][str(t)])) for t in Ts],
        "stem": round(st.median(e["stem"]["1500"]) * 1e3, 1),
        "stem_by_T": {t: round(st.median(e["stem"][str(t)]) * 1e3, 2) for t in Ts},
    }
    dpath = here / "raw" / f"dec-{m}.json"
    if dpath.exists():
        d = json.loads(dpath.read_text())
        Td = sorted(int(t) for t in d["per_step"])
        out["decoder"][m] = {
            "T": Td, "steps": d["steps"] + d["prefix"], "runs": d["runs"],
            "per_step": [round(st.median(d["per_step"][str(t)]) * 1e3, 2) for t in Td],
            "per_step_min": [round(min(d["per_step"][str(t)]) * 1e3, 2) for t in Td],
            "per_step_max": [round(max(d["per_step"][str(t)]) * 1e3, 2) for t in Td],
            "cross_kv": [round(st.median(d["cross_kv"][str(t)]) * 1e3, 2) for t in Td],
        }
(here / "cost_model.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
