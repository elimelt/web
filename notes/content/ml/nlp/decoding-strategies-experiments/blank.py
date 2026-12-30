"""How wide a beam has to be before it can return nothing at all.

    OPENBLAS_NUM_THREADS=2 python3 blank.py > blank.json

A beam of width k can finish the blank translation only if the end token is
among the k likeliest first tokens. Its place there, for the 300 sentences.
"""
import gzip, json, sys
import numpy as np
import nmt_numpy as N
import pieces

rows = [json.loads(l) for l in gzip.open("results.jsonl.gz", "rt", encoding="utf-8")]
first = {r["line"]: r for r in rows if r["k"] == 1}
src = open("data/newstest2021.en-de.src.en", encoding="utf-8").read().split("\n")
ref = open("data/newstest2021.en-de.ref.A.de", encoding="utf-8").read().split("\n")
sp = pieces.load()
m = N.Model("data/averaged-10-epoch.pt")
out = {}
for line, r in first.items():
    ckv = m.encode(pieces.encode(sp, src[line]))
    lp, st = m.step(ckv, m.init_state(), [m.bos], 0)
    assert abs(float(lp[0, m.eos]) - r["lp_empty"]) < 1e-3
    out[line] = {"place": int((lp[0] > lp[0, m.eos]).sum()) + 1}
    human = [m.tgt_stoi.get(w, -1) for w in pieces.encode(sp, ref[line])]
    if -1 not in human:  # score of the human translation, if every piece is known
        s = 0.0
        for t, w in enumerate(human + [m.eos]):
            s += float(lp[0, w])
            if w != m.eos:
                lp, st = m.step(ckv, st, [w], t + 1)
        out[line]["human"] = round(s, 3)
    out[line].update(blank=round(r["lp_empty"], 3), beam100=round(next(
        x["raw"]["logp"] for x in rows if x["line"] == line and x["k"] == 100), 3))
json.dump(out, sys.stdout)
