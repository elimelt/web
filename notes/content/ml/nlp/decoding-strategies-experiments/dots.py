"""Data of the page's figure of 300 translations, from the sweep.

    python3 dots.py          # writes the two files below; needs only the references

dots.json (in the figure's folder): lengths of the human translation and
of every returned output in sacreBLEU's tokens, which outputs were left in
English, and BLEU and mean log-probability per width. dots-texts.json: the texts themselves. Every BLEU score, length ratio and count
of short outputs is recomputed here and has to equal summary.json.
"""
import gzip, json, statistics
from bleu import bleu, stats, tokens
from leftovers import copied, hyp

FIG = "../../../../src/figures/ml/nlp/decoding-strategies/dots/dots.json"
WIDTHS = [1, 2, 3, 5, 10, 20, 50, 100]
lines_of = lambda f: open(f, encoding="utf-8").read().split("\n")
src = lines_of("data/newstest2021.en-de.src.en")
ref = lines_of("data/newstest2021.en-de.ref.A.de")
by = {}
for l in gzip.open("results.jsonl.gz", "rt", encoding="utf-8"):
    r = json.loads(l)
    by.setdefault(r["line"], {})[r["k"]] = r
want = json.load(open("summary.json"))["results"]

out = {"widths": WIDTHS, "line": list(by), "ref": [len(tokens(ref[l])) for l in by]}
for rule in ("raw", "norm"):
    cols, scores, logps, english = [], [], [], []
    for k, w in zip(WIDTHS, want[rule]):
        st = [stats(tokens(by[l][k][rule]["text"]), tokens(ref[l])) for l in by]
        total = [sum(x) for x in zip(*st)]
        assert round(bleu(total), 2) == w["bleu"]
        assert round(total[0] / total[1], 3) == w["ratio"]
        assert sum(s[0] < 0.5 * s[1] for s in st) == w["under_half_ref"]
        cols.append([s[0] for s in st])
        english.append([i for i, l in enumerate(by) if copied(l, hyp[l, k, rule])])
        scores.append(w["bleu"])
        logps.append(round(statistics.mean(by[l][k][rule]["logp"] for l in by), 3))
        assert abs(logps[-1] - w["mean_logp"]) < 1.1e-3
    out[rule] = {"len": cols, "bleu": scores, "logp": logps, "english": english}


def packed(text, base):
    """[characters shared with base at the start, at the end, what lies between]"""
    a = 0
    while a < min(len(text), len(base)) and text[a] == base[a]:
        a += 1
    b = 0
    while b < min(len(text), len(base)) - a and text[-1 - b] == base[-1 - b]:
        b += 1
    return [a, b, text[a:len(text) - b]]


texts = []
for l in by:
    seen, items, which = {}, [], []
    base = by[l][1]["raw"]["text"]
    for rule in ("raw", "norm"):
        for k in WIDTHS:
            o = by[l][k][rule]
            # One text can be cut into tokens in two ways, with two scores.
            key = o["text"], o["len"], round(o["logp"], 2)
            if key not in seen:
                seen[key] = len(items)
                items.append((packed(o["text"], base) if items else o["text"], round(o["logp"], 2), o["len"] + 1))
            which.append(seen[key])
    texts.append([src[l], round(by[l][1]["lp_empty"], 2), items, which])
dump = lambda x, f: json.dump(x, open(f, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
out["follow"] = texts[out["line"].index(462)]
dump(out, FIG)
dump(texts, "dots-texts.json")
