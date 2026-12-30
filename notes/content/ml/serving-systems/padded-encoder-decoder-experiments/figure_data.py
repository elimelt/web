"""Write the first figure's data from the lines of `cuts.py ... tiny.en grid`.

  python figure_data.py FIGURE/data.json LINES.jsonl...

Five recordings with their transcripts, and for each cut how many of all sentences ran on.
"""
import json, sys
from cuts import GRID
from whisper_torch import words

CLIPS = {
    "dr4-falr0/sa2": "Don't ask me to carry an oily rag like that.",
    "dr6-mbma1/si2207": "As we ate, we talked.",
    "dr8-fbcg1/si1612": "They've never met, you know.",
    "dr2-faem0/si1392": "Assume, for example, a situation where a farm has a packing shed and fields.",
    "dr6-fapb0/sa1": "She had your dark suit in greasy wash water all year.",
}
rows = {r["clip"]: r for p in sys.argv[2:] for r in map(json.loads, open(p))}
keys = [f"{a}+{e}" for a in GRID for e in GRID]
ran = lambda r, k: len(words(r["cuts"][k]["text"])) > 2 * r["words"]
out = {"stops": GRID, "sentences": len(rows), "ranWhole": sum(ran(r, "full") for r in rows.values()),
       "ran": {k: sum(ran(r, k) for r in rows.values()) for k in keys}, "clips": []}
for name, said in CLIPS.items():
    r, texts = rows[name], []
    at = lambda k: texts.index(t) if (t := r["cuts"][k]["text"].strip()) in texts else texts.append(t) or len(texts) - 1
    out["clips"].append({"said": said, "seconds": r["seconds"], "whole": at("full"), "cuts": {k: at(k) for k in keys}, "texts": texts})
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False, separators=(",", ":"))
