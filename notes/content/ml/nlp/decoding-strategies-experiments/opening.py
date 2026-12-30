"""What each token costs in the translations the page looks at closely.

    sh fetch.sh; OPENBLAS_NUM_THREADS=2 python3 opening.py > scores.json  # the figure reads it from its own folder

Every text and its total have to match what the sweep recorded. "place" is
the rank a translation's next token had among all candidates of a beam of 100
that was following it: the width a beam needs to take that step.
"""
import gzip, json, sys
import numpy as np
import nmt_numpy as N
import pieces
from beam_exp import beam_search

rows = {}
for l in gzip.open("results.jsonl.gz", "rt", encoding="utf-8"):
    r = json.loads(l)
    rows[r["line"], r["k"]] = r
lines_of = lambda f: open(f, encoding="utf-8").read().split("\n")
src = lines_of("data/newstest2021.en-de.src.en")
ref = lines_of("data/newstest2021.en-de.ref.A.de")
sp = pieces.load()
m = N.Model("data/averaged-10-epoch.pt")
W = 100


def costs(ckv, ids):
    """log-probability of each token and of the end, and its rank at that step"""
    st, last, out, rank = m.init_state(), m.bos, [], []
    for t, w in enumerate(ids + [m.eos]):
        lp, st = m.step(ckv, st, [last], t)
        out.append(round(float(lp[0, w]), 4))
        rank.append(int((lp[0] > lp[0, w]).sum()) + 1)
        last = w
    return {"pieces": [m.tgt_itos[w] for w in ids] + ["</s>"], "logp": out, "rank": rank}


def places(ckv, ids):
    hyps, scores, st, place = [[]], np.zeros(1), m.init_state(), []
    for t, w in enumerate(ids + [m.eos]):
        lp, st = m.step(ckv, st, [h[-1] if h else m.bos for h in hyps], t)
        cand, V = (scores[:, None] + lp).ravel(), lp.shape[1]
        at = hyps.index(ids[:t]) * V + w
        place.append(int((cand > cand[at]).sum()) + 1)
        top = np.argsort(-cand, kind="stable")[: 2 * W]
        keep = [(int(i) // V, int(i) % V) for i in top if i % V != m.eos][:W]
        scores = np.array([cand[b * V + v] for b, v in keep])
        hyps = [hyps[b] + [v] for b, v in keep]
        st = N.reorder(st, np.array([b for b, _ in keep]))
    return place


out = []
for line, wanted in ((462, {"cut": (100, "raw"), "full": (10, "raw")}),
                     (818, {"cut": (100, "raw"), "copy": (50, "norm"), "full": (10, "norm")})):
    words = pieces.encode(sp, src[line])
    assert len(words) == rows[line, 1]["src_len"]
    ckv = m.encode(words)
    blank = costs(ckv, [])
    assert abs(sum(blank["logp"]) - rows[line, 1]["lp_empty"]) < 1e-3
    case = {"line": line, "source": src[line], "reference": ref[line], "blank": blank}
    for name, (k, rule) in wanted.items():
        want = rows[line, k][rule]
        fin, _, _ = beam_search(m, ckv, k, 2 * len(words) + 10)
        ids = next([int(w) for w in h] for h, s in fin if abs(s - want["logp"]) < 1e-3 and len(h) == want["len"])
        case[name] = {"text": want["text"], **costs(ckv, ids), "place": places(ckv, ids)}
        assert abs(sum(case[name]["logp"]) - want["logp"]) < 5e-3, sum(case[name]["logp"])
    human = [m.tgt_stoi[w] for w in pieces.encode(sp, ref[line])] if all(w in m.tgt_stoi for w in pieces.encode(sp, ref[line])) else None
    if human:
        case["reference_logp"] = round(sum(costs(ckv, human)["logp"]), 3)
    out.append(case)
json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))
