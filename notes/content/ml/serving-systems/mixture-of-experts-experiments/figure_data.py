"""Data for the note's two figures, block 12. Run note_numbers.py first. usage: python figure_data.py"""
import json
from routes import *

a, z = halves(12)
fig = HERE.parents[3] / "src/figures/ml/serving-systems/mixture-of-experts"
loads = {"posts": a["prose"], "more": z["prose"], "code": z["code"], "shakespeare": z["shakespeare"], "math": z["math"]}
(fig / "expert-seats/tokens.json").write_text("{\n" + ",\n".join(f'  "{k}": {json.dumps(v.tolist(), separators=(",", ":"))}' for k, v in loads.items()) + "\n}\n")
rows = json.loads((HERE / "numbers.json").read_text())["gapped, block 12, batch size"]
(fig / "batch-size/curves.json").write_text("[\n" + ",\n".join("  " + json.dumps(r) for r in rows) + "\n]\n")
